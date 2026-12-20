require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const pool = require("./db");
const { buildAllocatedOrderItemRevenueCte } = require("./services/allocatedOrderItemRevenueSql");
const { buildAssetOrderDownloadBreakdownSql } = require("./services/assetOrderDownloadBreakdownSql");
const { buildContributorPerformanceBreakdownSql } = require("./services/contributorPerformanceBreakdownSql");
const { buildUploadHourBreakdownSql } = require("./services/uploadHourBreakdownSql");
const { recordActualDownloadEvent } = require("./services/actualDownloadEvents");
const {
  buildContributorDisplayNameSql,
  buildContributorOrderTotalsCte
} = require("./services/contributorDownloadBreakdownSql");
const { snapshotUploaderIdentity } = require("./services/uploaderIdentitySnapshot");
const { resolveUploadLocation } = require("./services/uploadGeolocation");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require('crypto');
const axios = require("axios");
const sharp = require("sharp");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const sanitizeHtml = require("sanitize-html");
const { sendMail, getSenderEmail } = require("./email/mailer");
const { startEmailWorker } = require("./email/worker");
const { normalizeRecipients, resolveNotificationEventKey, buildNotificationEmailContent } = require("./email/notificationRules");
const { getZonedDateKey, getZonedDateTimeParts, getZonedTimeKey } = require("./utils/zonedDateTime");
const { createMessagingRouter, createAssetNotifications, createCouponNotifications, createDirectMessage, recordEvent, recordBusinessEvent, publishEvent } = require("./messaging");
const { getUserFacingFailedLoginMessage, sanitizeLoginSecurityMessage } = require("./utils/loginSecurityPrivacy");
const { buildMyUploadsQuery } = require("./myUploadsQuery");
const { registerOrderRoutes } = require("./orders");
const { registerContributorOfferBenefitRoutes } = require("./routes/contributor-offer-benefit");
const { createGoogleSearchConsoleRouter } = require("./routes/google-search-console");
const { createGoogleAnalyticsRouter } = require("./routes/google-analytics");
const { createAdminEmailSettingsRouter } = require("./routes/admin-email-settings-routes");
const {
  NEWSLETTER_AUDIENCES,
  NEWSLETTER_ATTACHMENT_FOLDER,
  getNewsletterAttachmentContentType,
  findNewsletterRecipients,
  isNewsletterAttachmentFilename,
  normalizeRecipientEmails,
  processDuePromotionNewsletters,
  queueNewsletterCampaign,
} = require("./services/promotionNewsletters");
const {
  PROMOTIONAL_BANNER_ICON_FOLDER,
  assignPromotionalBannerSlugs,
  createPromotionalBannerIcon,
  getPromotionalBannerIconFilename,
  isSupportedPromotionalBannerIconUpload,
  parsePromotionalBannerAssetIds,
  slugifyPromotionalBannerName,
  validatePromotionalBanner,
} = require("./services/promotionBannerIcons");
const {
  calculateBestBundleTierDiscount,
  isBundleOfferDateActive,
  validateBundleDiscountSchedule,
  validateBundleDiscountTiers,
} = require("./utils/bundleDiscounts");
const { summarizeContributorDownloadWindowCounts, summarizeContributorUploadWindowCounts } = require("./dashboardStats");
const { createAssetServingHandler, encodeAssetPath, resolveAssetFile, sendAssetFile } = require("./utils/assetServing");
const { sanitizePublicAsset, sanitizePublicAssets } = require("./utils/publicAssetSerializer");
const { applyWatermarkToBuffer, generateWatermarkSvg } = require("./utils/watermarkEngine");
const { getAssetSourceDimensions } = require("./utils/assetDimensions");
const thumbnailQueue = require("./thumbnail-queue-worker");
const assetThumbnails = require("./utils/assetThumbnails");
const { deleteAssetCompletely } = require("./services/assetDeletion");
const { deleteAssetVideoPreview } = require("./services/assetVideoPreviewDeletion");
const { moveAssetFileAndUpdate } = require("./services/assetFileMove");
const { resolveUploadLimitBytes } = require("./uploadLimits");
const {
  CHUNK_UPLOAD_SIZE_BYTES,
  assembleChunkedUpload,
  cleanupChunkUploadSession,
  cleanupExpiredChunkUploads,
  initializeChunkUpload,
  readSession,
  saveUploadChunk,
} = require("./services/chunkedAssetUpload");
const {
  ensureSafeParent,
  recoverAssetLifecycleOperations,
} = require("./services/assetLifecycleOperations");
const {
  hashStagedUpload,
  cleanupAbandonedUploadStaging,
  inspectExistingUpload,
  normalizeUploadRequestId,
  publishStagedUpload,
} = require("./services/assetUploadLifecycle");
const { checkAssetLifecycleSchema } = require("./services/assetLifecycleSchema");
const assetStorageConnections = require("./services/assetStorageConnections");
const assetStorageCardConnections = require("./services/assetStorageCardConnections");
const assetStorageCardCounts = require("./services/assetStorageCardCounts");
const brandingLogoStorage = require("./services/brandingLogoStorage");
const { PAGE_CONTENT_IMAGE_FIELDS } = brandingLogoStorage;
const sitemapSettings = require("./services/sitemapSettings");
const { createRedirectRulesService } = require("./services/redirectRules");
const { createSitemapGenerator } = require("./services/sitemapGenerator");
const { createSitemapScheduleSettings, createSitemapScheduler } = require("./services/sitemapSchedule");
const { createSitemapRouter } = require("./routes/sitemap-routes");
const { createPrivacyPolicyRouter } = require("./routes/privacy-policy-routes");
const { createTermsAndConditionsRouter } = require("./routes/terms-and-conditions-routes");
const { createCookiePolicyRouter } = require("./routes/cookie-policy-routes");
const { createHelpCenterRouter } = require("./routes/help-center-routes");
const { createVisitorLogsRouter } = require("./routes/visitor-logs");
const { createAnalyticsAssetsRouter } = require("./routes/analytics-assets");
const { createAnalyticsHourlyDownloadsRouter } = require("./routes/analytics-hourly-downloads");
const { createTrendingAssetsScheduler } = require("./services/trendingAssets");
const { createDevelopersRouter } = require("./routes/developers-routes");
const { createPartnersRouter } = require("./routes/partners-routes");
const { createCompanyPageContentRouter } = require("./routes/company-page-content-routes");
const { createLinksScanner } = require("./services/linksScanner");
const { createLinksScanRouter } = require("./routes/links-scan-routes");
const { createThumbnailGenerationSettingsRouter } = require("./routes/thumbnail-generation-settings-routes");
const { updateStorageRootInEnv, updateStorageRootsInEnv } = require("./services/assetStorageEnvironment");
const { getDisconnectedStorageForRequest } = assetStorageConnections;
const { resolveDownloadLocation } = require("./services/downloadLocation");
const {
  getIpGeolocation,
  getStructuredIpGeolocation,
  getReverseGeolocation,
} = require("./services/ipGeolocation");
const { buildAnalyticsCsv } = require("./services/analyticsCsv");
const loginSecurity = require("./services/loginSecurity");
const adminLoginSecurity = require("./services/adminLoginSecurity");
const {
  buildRecoveryEmailRecipientList,
  hasRecoveryDeliveryToRecipient,
  sendRecoveryEmailToRecipients,
} = require("./services/adminAuthEmail");
const {
  createFinalUploadFilename,
  getAssetUploadTimeZone,
  getUploadDateParts,
  sanitizeOriginalUploadFilename,
  sanitizeUploadUsername,
} = require("./services/assetUploadFilename");
const {
  createRemoteAssetUploadProxy,
  createRemoteChunkedUploadProxy,
  shouldProxyRemoteAssetUpload,
} = require("./services/remoteAssetUploadProxy");
const {
  getAutomaticAssetCollection,
  isThumbnailRequiredForCollection,
  isAllowedAssetUploadFile,
  resolveAssetCollection,
} = require("./services/assetUploadValidation");
const { SUPPORTED_VIDEO_EXTENSIONS } = require("./services/videoFormats");
const { prepareRemoteAssetFileAuthorization } = require("./services/remoteAssetFileAuthorization");
const { releaseUploadLocks } = require("./services/uploadLockCleanup");
const ProcessorDetector = require("./thumbnail-engine/processor-detector");
const adminThumbnailRoutes = require("./routes/admin-thumbnail-routes");
const restoreRoutes = require("./routes/restore-routes");
const { createBackupRouter } = require("./routes/backup-routes");
const { createAdminVerifier } = require("./middleware/createAdminVerifier");
const { getDirectoryStorageStats } = require("./services/directoryStorageStats");
const { resolvePostgresDataDirectory } = require("./services/postgresDataDirectory");
const { INACTIVITY_TIMEOUT_MS, isInactivityExpired, revokeAllAuthSessions } = require("./services/inactivitySessions");
const {
  getAssetServerHttpOrigin,
  getCorsAllowedOrigins,
} = require("./config");
const {
  browseStorageDirectory,
  createStorageDirectory,
  getAllowedStorageRoots,
  resolveAllowedDirectory,
  validateStorageRootPair,
} = require("./services/storageLocationBrowser");
const processorFactory = require("./thumbnail-engine/processor-factory");
const {
  proxyRemoteVideoPreviewDelete,
  proxyRemoteThumbnail,
  shouldProxyRemoteThumbnail,
} = require("./utils/thumbnailRemoteProxy");
const {
  buildOptionalThumbnailName,
  getPublicThumbnailUrl,
  getThumbnailStorageDirectory,
  buildGeneratedThumbnailPath,
  getOptionalThumbnailQuality,
  createWatermarkedOptionalThumbnail,
} = require("./utils/assetThumbnail");

const app = express();
const FRONTEND_BUILD_PATH = path.join(path.resolve(__dirname, ".."), "frontend", "build");
const FRONTEND_INDEX_PATH = path.join(FRONTEND_BUILD_PATH, "index.html");
const JWT_SECRET = process.env.JWT_SECRET || "secretkey";
const LEGACY_JWT_SECRET = "secretkey";
const INACTIVE_CONTRIBUTOR_LOGIN_FILTER = "(u.last_login_at IS NULL OR u.last_login_at <= CURRENT_TIMESTAMP - INTERVAL '90 days')";

const acceptsHtmlDocument = (req) => (req.get("accept") || "")
  .split(",")
  .some((mediaType) => mediaType.split(";")[0].trim().toLowerCase() === "text/html");

const BLOG_HTML_OPTIONS = {
  allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "a", "img", "span", "div"],
  allowedAttributes: {
    a: ["href", "target", "rel", "title"],
    img: ["src", "alt", "title", "width", "height"],
    "*": ["style"]
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard"
};

const NEWSLETTER_HTML_OPTIONS = {
  ...BLOG_HTML_OPTIONS,
  allowedSchemesByTag: {
    img: [...BLOG_HTML_OPTIONS.allowedSchemes, "cid"]
  },
  allowedTags: [...BLOG_HTML_OPTIONS.allowedTags, "font"],
  allowedAttributes: {
    ...BLOG_HTML_OPTIONS.allowedAttributes,
    font: ["face", "size", "color"]
  }
};
const sanitizeBlogContent = (content) => sanitizeHtml(String(content || ""), BLOG_HTML_OPTIONS);
const sanitizeBlogRow = (row) => row ? { ...row, content: sanitizeBlogContent(row.content) } : row;
const getNewsletterAttachmentDirectory = () => path.join(
  assetThumbnails.getThumbnailStorageRoot(),
  NEWSLETTER_ATTACHMENT_FOLDER
);

async function cleanupExpiredAuthSessions() {
  const result = await pool.query(
    `DELETE FROM auth_sessions
     WHERE last_activity_at <= NOW() - ($1::double precision * INTERVAL '1 millisecond')`,
    [INACTIVITY_TIMEOUT_MS]
  );
  return result.rowCount || 0;
}

async function ensureAuthSessionsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_sessions (
      session_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await loginSecurity.ensureLoginSecuritySchema(pool);
  await adminLoginSecurity.ensureAdminLoginSecuritySchema(pool);
  const revokedSessions = await revokeAllAuthSessions(pool);
  if (revokedSessions > 0) {
    console.log(`Revoked ${revokedSessions} authentication session(s) after server startup.`);
  }
  await cleanupExpiredAuthSessions();
}

async function ensureLoginLocationEventsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_location_events (
      session_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      accuracy DOUBLE PRECISION,
      captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS login_location_events_user_time_idx
    ON login_location_events(user_id, captured_at DESC)
  `);
}

function verifyJwtToken(token) {
  const secrets = Array.from(new Set([JWT_SECRET, LEGACY_JWT_SECRET].filter(Boolean)));
  let lastError = null;

  for (const secret of secrets) {
    try {
      return jwt.verify(token, secret);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Invalid token");
}

function signJwtToken(payload, options = {}) {
  return jwt.sign(payload, JWT_SECRET || LEGACY_JWT_SECRET, options);
}

const verifyAdmin = createAdminVerifier({
  pool,
  jwtSecret: JWT_SECRET,
  verifyToken: verifyJwtToken,
});
const allowedCorsOrigins = getCorsAllowedOrigins();
const sitemapGenerator = createSitemapGenerator({
  pool,
  settings: sitemapSettings,
  siteUrl: () => process.env.SITE_URL,
});
const sitemapScheduler = createSitemapScheduler({
  settings: createSitemapScheduleSettings(),
  generator: sitemapGenerator,
});
sitemapScheduler.start();
const linksScanner = createLinksScanner({
  pool,
  allowedOrigins: allowedCorsOrigins,
  chromePath: process.env.LINK_SCAN_CHROME_PATH,
});
const redirectRules = createRedirectRulesService(pool);

/* ---------------- FILE UPLOAD CONFIG ---------------- */

const storage = multer.diskStorage({

  destination: function (req, file, cb) {
    if (!req.uploadStagingPath) return cb(new Error("Upload staging was not initialized."));
    cb(null, req.uploadStagingPath);
  },

  filename: function (req, file, cb) {

    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_");
    cb(null, `${Date.now()}-${crypto.randomUUID()}-${safeName}`);

  },

});

const createUploadMiddleware = (fileSize = assetThumbnails.MAX_SOURCE_BYTES) => multer({
  storage,
  limits: { fileSize },
  fileFilter: (req, file, cb) => {
    const isAllowed = isAllowedAssetUploadFile(file);
    if (isAllowed) {
      cb(null, true);
    } else {
      cb(new Error(
        file.fieldname === "thumbnail"
          ? "Optional thumbnail must be an image file such as JPG, PNG, WEBP, GIF, or SVG."
          : "Only supported image, design, document, video, and project files are allowed"
      ));
    }
  }
});

const upload = createUploadMiddleware();

const newsletterAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 5
  },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const blockedExtensions = new Set([
      ".apk", ".app", ".bat", ".cmd", ".com", ".cpl", ".dll", ".dmg", ".exe",
      ".hta", ".jar", ".js", ".jse", ".msi", ".mjs", ".php", ".ps1", ".reg",
      ".scr", ".sh", ".svg", ".vbe", ".vbs"
    ]);
    if (blockedExtensions.has(extension)) {
      cb(new Error("This file type cannot be attached to a newsletter."));
      return;
    }
    cb(null, true);
  }
});

const promotionalBannerIconUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (!isSupportedPromotionalBannerIconUpload(file)) {
      cb(new Error("Choose an image file for the banner icon."));
      return;
    }
    cb(null, true);
  }
});

const handleNewsletterAttachmentUpload = (req, res, next) => {
  newsletterAttachmentUpload.array("attachments", 5)(req, res, (error) => {
    if (error) {
      const status = ["LIMIT_FILE_SIZE", "LIMIT_FILE_COUNT", "LIMIT_UNEXPECTED_FILE"].includes(error.code)
        ? 413
        : 400;
      return res.status(status).json({ error: error.message || "Newsletter attachment upload failed." });
    }
    next();
  });
};

const handlePromotionalBannerIconUpload = (req, res, next) => {
  promotionalBannerIconUpload.single("icon")(req, res, (error) => {
    if (error) {
      const status = ["LIMIT_FILE_SIZE", "LIMIT_FILE_COUNT", "LIMIT_UNEXPECTED_FILE"].includes(error.code)
        ? 413
        : 400;
      return res.status(status).json({ error: error.message || "Banner icon upload failed." });
    }
    next();
  });
};

const payoutUpload = multer({
  storage: multer.diskStorage({
    destination: async (req, file, cb) => {
      try {
        const token = String(req.headers.authorization || "").split(" ")[1];
        const decoded =
          verifyJwtToken(token);
        const userResult = await pool.query("SELECT username FROM users WHERE id = $1", [decoded.user]);
        if (!userResult.rows[0]) return cb(new Error("User not found"));
        const uploadPath = path.join(__dirname, "uploads", userResult.rows[0].username || "unknown", "bank");
        fs.mkdirSync(uploadPath, { recursive: true });
        cb(null, uploadPath);
      } catch (err) {
        cb(err);
      }
    },
    filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_")}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|jpg|png|webp)$/.test(file.mimetype) || file.mimetype === "application/pdf") return cb(null, true);
    cb(new Error("Cancelled check must be a PDF or image file"));
  },
});

const COMPANY_PAGE_HERO_FIELDS = ["aboutHero", "pricingHero", "careersHero", "contactHero"];
const PAGE_CONTENT_IMAGE_TYPES = Object.values(PAGE_CONTENT_IMAGE_FIELDS).flatMap((fields) => Object.values(fields));
const BRANDING_PAGE_IMAGE_FIELDS = [...COMPANY_PAGE_HERO_FIELDS, ...PAGE_CONTENT_IMAGE_TYPES];
const PROFILE_ICON_FIELDS = ["profileIconCustomer", "profileIconContributor", "profileIconAdmin"];

const brandingStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    try {
      const defaultBrandingDirectory = path.join(__dirname, "uploads", "branding");
      const brandingDir = [
        "logo",
        "favicon",
        "watermarkLogo",
        "watermarkFavicon",
        "heroBanner",
        "customerBanner",
        "contributorBanner",
        "profileIconCustomer",
        "profileIconContributor",
        "profileIconAdmin",
        ...BRANDING_PAGE_IMAGE_FIELDS,
      ].includes(file.fieldname)
        ? brandingLogoStorage.getUploadDirectory()
        : defaultBrandingDirectory;
      if (brandingDir === defaultBrandingDirectory) {
        fs.mkdirSync(brandingDir, { recursive: true });
      } else {
        const stats = fs.lstatSync(brandingDir);
        if (stats.isSymbolicLink() || !stats.isDirectory()) {
          return cb(new Error("The selected branding folder is unavailable."));
        }
        fs.accessSync(brandingDir, fs.constants.W_OK);
      }
      cb(null, brandingDir);
    } catch (error) {
      cb(error);
    }
  },
  filename: function (req, file, cb) {
    let fieldName = file.fieldname;
    if (fieldName === 'watermarkLogo') fieldName = 'watermarkLogo';
    if (fieldName === 'watermarkFavicon') fieldName = 'watermarkFavicon';
    if (fieldName === "favicon") fieldName = "favicon";
    if (fieldName === "logo") fieldName = "logo";
    if (fieldName === "heroBanner") fieldName = "heroBanner";
    if (fieldName === "customerBanner") fieldName = "customerBanner";
    if (fieldName === "contributorBanner") fieldName = "contributorBanner";
    if (["customerBanner", "contributorBanner"].includes(fieldName)) {
      try {
        return cb(null, brandingLogoStorage.getBrandingUploadFilename(
          file.destination,
          file.originalname,
          getBrandingConfig()[fieldName]
        ));
      } catch (error) {
        return cb(error);
      }
    }
    if (["watermarkLogo", "watermarkFavicon", "heroBanner"].includes(fieldName)) {
      try {
        const filename = brandingLogoStorage.getOriginalBrandingFilename(file.originalname);
        const availableFilename = brandingLogoStorage.getAvailableBrandingFilename(file.destination, filename);
        const currentFile = brandingLogoStorage.getLogoDetails(getBrandingConfig()[fieldName]);
        const replacesCurrentFile = currentFile?.filename === filename &&
          path.resolve(currentFile.sourceDirectory) === path.resolve(file.destination);
        if (availableFilename !== filename && !replacesCurrentFile) {
          return cb(new Error(`A branding file named "${filename}" already exists; it was not renamed or overwritten.`));
        }
        return cb(null, filename);
      } catch (error) {
        return cb(error);
      }
    }
    if (BRANDING_PAGE_IMAGE_FIELDS.includes(fieldName)) {
      try {
        return cb(null, brandingLogoStorage.getAvailableBrandingFilename(file.destination, file.originalname));
      } catch (error) {
        return cb(error);
      }
    }
    if (PROFILE_ICON_FIELDS.includes(fieldName)) {
      try {
        return cb(null, brandingLogoStorage.getAvailableBrandingFilename(file.destination, file.originalname));
      } catch (error) {
        return cb(error);
      }
    }
    const ext = path.extname(file.originalname) || ".png";
    const version = ["logo", "favicon"].includes(fieldName)
      ? `-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`
      : "";
    cb(null, `${fieldName}${version}${ext}`);
  }
});

const brandingUpload = multer({
  storage: brandingStorage,
  limits: {
    fileSize: 3 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (
      PAGE_CONTENT_IMAGE_TYPES.includes(file.fieldname) &&
      !["image/png", "image/jpeg"].includes(file.mimetype)
    ) {
      cb(new Error("Page content images must be PNG or JPEG files"));
      return;
    }
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
      return;
    }
    cb(new Error("Only image files are allowed for branding"));
  }
});

const profileIconUpload = multer({
  storage: brandingStorage,
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "image/png") {
      cb(null, true);
      return;
    }
    cb(new Error("Profile icons must be PNG files"));
  }
});

const handleBrandingUpload = (req, res, next) => {
  brandingUpload.any()(req, res, (err) => {
    if (err) {
      console.error("Branding upload error", err.message || err);
      return res.status(400).json({ error: err.message || "Branding upload failed" });
    }
    next();
  });
};
/* ---------------- MIDDLEWARE ---------------- */

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedCorsOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'Content-Type', 'Content-Length']
  })
);

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use("/admin/backup", createBackupRouter({
  pool,
  verifyAdmin,
  projectRoot: path.resolve(__dirname, ".."),
  serviceOptions: {
    getStorageRoots: () => assetStorageConnections.getConfiguredStorageRoots(),
  },
}));
app.use(cookieParser());
app.use(createGoogleSearchConsoleRouter({ pool, verifyAdmin, allowedOrigins: allowedCorsOrigins }));
app.use(createGoogleAnalyticsRouter({ pool, verifyAdmin, allowedOrigins: allowedCorsOrigins }));
app.use((req, res, next) => {
  let connections;
  try {
    connections = assetStorageConnections.get();
  } catch (error) {
    console.error("Failed to read asset storage connection settings", error);
    return res.status(500).json({ error: "Unable to read asset storage connection settings" });
  }

  const disconnectedStorage = getDisconnectedStorageForRequest(
    req.method,
    req.path,
    connections,
    assetStorageCardConnections.get()
  );
  if (disconnectedStorage === "thumbnails") {
      return res.status(503).json({ error: "THUMBNAIL_STORAGE_DISCONNECTED" });
  }
  if (disconnectedStorage === "assets") {
      return res.status(503).json({ error: "ASSET_STORAGE_DISCONNECTED" });
  }

  return next();
});

app.use(async (req, res, next) => {
  if (req.method !== "GET" || !acceptsHtmlDocument(req) || req.path.startsWith("/api/") || req.path.startsWith("/admin/")) {
    return next();
  }

  try {
    const rule = await redirectRules.find(req.originalUrl);
    if (rule && rule.redirect_to !== req.originalUrl) {
      return res.redirect(302, rule.redirect_to);
    }
  } catch (error) {
    console.error("Failed to resolve redirect rule", error);
  }

  return next();
});

if (process.env.NODE_ENV === "production") {
  app.get(["/profile", "/dashboard", "/favorites"], (req, res, next) => {
    if (!acceptsHtmlDocument(req)) return next();
    return res.sendFile(FRONTEND_INDEX_PATH);
  });
}

const SUPPORTED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".tif", ".tiff"];
const SHARP_RASTER_PREVIEW_EXTENSIONS = new Set([
  ...SUPPORTED_IMAGE_EXTENSIONS,
  ".tif",
  ".tiff",
  ".heif",
  ".heic",
]);
const MIN_ASSET_PREVIEW_DIMENSION = 16;
const MIN_ASSET_PREVIEW_SHORT_DIMENSION = 8;

const hasMeaningfulPreviewDimensions = (width, height) =>
  Number.isFinite(Number(width)) &&
  Number.isFinite(Number(height)) &&
  Math.max(Number(width), Number(height)) >= MIN_ASSET_PREVIEW_DIMENSION &&
  Math.min(Number(width), Number(height)) >= MIN_ASSET_PREVIEW_SHORT_DIMENSION;
const IMAGE_CONTENT_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".heif": "image/heif",
  ".heic": "image/heic",
};

const UNSUPPORTED_PREVIEW_CACHE_TTL_MS = 5 * 60 * 1000;
const UNSUPPORTED_PREVIEW_CACHE_LIMIT = 256;
const unsupportedPreviewSources = new Map();

const isUnsupportedPreviewError = (error) =>
  /unsupported image format|premature end|truncated|corrupt|unable to decode/i.test(String(error?.message || ""));

const getProportionalPreviewDimensions = (metadata, scale = 0.2) => {
  const swapsOrientation = [5, 6, 7, 8].includes(metadata.orientation);
  const width = metadata.autoOrient?.width || (swapsOrientation ? metadata.height : metadata.width);
  const height = metadata.autoOrient?.height || (swapsOrientation ? metadata.width : metadata.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Preview source has invalid dimensions");
  }
  const scaledWidth = Math.round(width * scale);
  const scaledHeight = Math.round(height * scale);
  // Retain tiny originals when either 20% axis would be under 2px, avoiding a distorted 1px image.
  if (scaledWidth < 2 || scaledHeight < 2) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }
  return { width: scaledWidth, height: scaledHeight };
};

const cacheUnsupportedPreviewSource = (sourcePath) => {
  if (unsupportedPreviewSources.size >= UNSUPPORTED_PREVIEW_CACHE_LIMIT) {
    unsupportedPreviewSources.delete(unsupportedPreviewSources.keys().next().value);
  }
  unsupportedPreviewSources.set(sourcePath, Date.now() + UNSUPPORTED_PREVIEW_CACHE_TTL_MS);
};

/* Thumbnail processing support */
const THUMBNAIL_SUPPORTED_EXTENSIONS = [
  ".ai", ".eps", ".psd", ".psb", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".tif", ".tiff",
  ".pdf", ".zip", ...SUPPORTED_VIDEO_EXTENSIONS, ".aep", ".prproj",
];
const THUMBNAIL_SUPPORTED_MIMES = [
  "application/x-illustrator",
  "application/postscript",
  "image/vnd.adobe.photoshop",
];

const isThumbnailSupportedFile = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  return THUMBNAIL_SUPPORTED_EXTENSIONS.includes(ext);
};

const normalizeBrandingAssetPath = (value) => {
  if (!value) return "";
  let normalized = String(value).trim();
  normalized = normalized.replace(/^\/+/, "");
  normalized = normalized.replace(/^api\/files\/+/, "");
  normalized = normalized.replace(/^uploads[\\/]+/, "");
  normalized = normalized.replace(/^branding[\\/]+/, "branding/");
  return normalized;
};

const resolveUploadFilePath = (value) => {
  const rawValue = String(value || "").trim();
  if (!rawValue) {
    throw new Error("Missing file path");
  }

  const normalizedInput = rawValue.replace(/^\/+/, "");
  const normalizedPath = path.normalize(normalizedInput);
  if (normalizedPath === "." || normalizedPath.startsWith("..") || path.isAbsolute(normalizedPath)) {
    throw new Error("Invalid file path");
  }

  const uploadsRoot = assetThumbnails.getOriginalAssetStorageRoot(image.filename);
  const absolutePath = path.resolve(uploadsRoot, normalizedPath);
  const relativeToUploads = path.relative(uploadsRoot, absolutePath);

  if (!relativeToUploads || relativeToUploads.startsWith("..") || path.isAbsolute(relativeToUploads)) {
    throw new Error("Invalid file path");
  }

  return { absolutePath, uploadsRoot };
};

const proxyPc2AssetRequest = async (req, res, upstreamPath, options = {}) => {
  if (!/^(GET|HEAD)$/i.test(req.method)) {
    return res.status(405).json({ error: "Method not allowed" });
  }

  let localAssetRoot = null;
  try {
    const processImage = Boolean(options.processImage && req.method === "GET");
    if (processImage) {
      const unsupportedUntil = unsupportedPreviewSources.get(upstreamPath);
      if (unsupportedUntil > Date.now()) {
        return res.status(415).json({ error: "Image preview unavailable" });
      }
      if (unsupportedUntil) unsupportedPreviewSources.delete(upstreamPath);
    }
    let response;
    if (options.localAssetPath && (localAssetRoot = getLocalAssetRoot(options.localAssetPath))) {
      const localFilePath = await resolveAssetFile(localAssetRoot, options.localAssetPath);
      if (!processImage) {
        return sendAssetFile(req, res, localAssetRoot, options.localAssetPath);
      }
      response = {
        status: 200,
        headers: {
          "content-type": IMAGE_CONTENT_TYPES[path.extname(localFilePath).toLowerCase()] || "image/octet-stream",
        },
        data: await fs.promises.readFile(localFilePath),
      };
    } else {
      const assetServerOrigin = getAssetServerHttpOrigin();
      const queryIndex = req.originalUrl.indexOf("?");
      const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : "";
      response = await axios.request({
        method: req.method.toLowerCase(),
        url: `${assetServerOrigin}${upstreamPath}${query}`,
        responseType: processImage ? "arraybuffer" : "stream",
        decompress: false,
        headers: {
          authorization: Object.prototype.hasOwnProperty.call(options, "authorization")
            ? options.authorization
            : req.headers.authorization,
          accept: req.headers.accept,
          range: req.headers.range,
        },
        timeout: 30000,
        maxRedirects: 0,
        validateStatus: () => true,
      });
    }

    res.status(response.status);
    const cacheControlOverride = Boolean(
      res.locals?.immutableThumbnail && response.status >= 200 && response.status < 300
    );
    if (cacheControlOverride) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
    for (const header of [
      "content-type",
      "content-length",
      "content-disposition",
      "cache-control",
      "etag",
      "last-modified",
      "expires",
      "accept-ranges",
      "content-range",
    ]) {
      if (processImage && ["content-length", "etag", "last-modified", "accept-ranges", "content-range"].includes(header)) {
        continue;
      }
      if (header === "cache-control" && cacheControlOverride) {
        continue;
      }
      if (response.headers[header] !== undefined) {
        res.setHeader(header, response.headers[header]);
      }
    }

    if (processImage && response.status >= 200 && response.status < 300) {
      const contentType = String(response.headers["content-type"] || "");
      const imageBuffer = Buffer.from(response.data);

      if (options.strictImageProcessing && !contentType.startsWith("image/")) {
        return res.status(415).json({ error: "Image preview unavailable" });
      }

      if (contentType.startsWith("image/")) {
        const requestedQuality = Number(req.query.quality ?? 50);
        const quality = Number.isFinite(requestedQuality)
          ? Math.min(100, Math.max(10, requestedQuality))
          : 50;

        try {
          const sourceMetadata = await sharp(imageBuffer).metadata();
          if (!hasMeaningfulPreviewDimensions(sourceMetadata.width, sourceMetadata.height)) {
            return res.status(422).json({
              error: `Preview source is too small to be a valid stock asset (minimum ${MIN_ASSET_PREVIEW_DIMENSION} px on the long side and ${MIN_ASSET_PREVIEW_SHORT_DIMENSION} px on the short side).`,
            });
          }
          const resizeOptions = options.scaleFactor
            ? getProportionalPreviewDimensions(sourceMetadata, options.scaleFactor)
            : { width: 1920, height: 1920 };
          const resizedBuffer = await sharp(imageBuffer)
            .rotate()
            .resize({ ...resizeOptions, fit: "inside", withoutEnlargement: true })
            .toBuffer();
          let preview = sharp(resizedBuffer);

          if (options.watermark) {
            const metadata = await preview.metadata();
            const watermarkSvg = await generateWatermarkSvg(metadata.width || 1920, metadata.height || 1080);
            preview = preview.composite([{ input: watermarkSvg, blend: "over" }]);
          }

          const previewBuffer = options.outputFormat === "webp"
            ? await preview.webp({ quality }).toBuffer()
            : await preview.jpeg({ quality }).toBuffer();
          const previewMetadata = await sharp(previewBuffer).metadata();
          if (!hasMeaningfulPreviewDimensions(previewMetadata.width, previewMetadata.height)) {
            return res.status(422).json({
              error: `Generated preview is too small to be a valid stock asset (minimum ${MIN_ASSET_PREVIEW_DIMENSION} px on the long side and ${MIN_ASSET_PREVIEW_SHORT_DIMENSION} px on the short side).`,
            });
          }
          res.status(200);
          res.set("Content-Type", options.outputFormat === "webp" ? "image/webp" : "image/jpeg");
          res.set("Content-Length", String(previewBuffer.length));
          if (!String(res.getHeader("Cache-Control") || "").includes("no-store")) {
            res.set("Cache-Control", "public, max-age=300");
          }
          return res.send(previewBuffer);
        } catch (error) {
          if (isUnsupportedPreviewError(error)) {
            cacheUnsupportedPreviewSource(upstreamPath);
            return res.status(415).json({ error: "Image preview unavailable" });
          }
          if (options.strictImageProcessing) {
            console.error("Catalog image preview processing failed", error.message || error);
            return res.status(422).json({ error: "Image preview could not be processed" });
          }
          console.warn("SERVER image preview optimization failed", error.message);
          res.set("Content-Type", contentType);
          return res.send(imageBuffer);
        }
      }

      return res.send(imageBuffer);
    }

    if (processImage) {
      return res.send(Buffer.from(response.data));
    }

    response.data.on("error", (error) => {
      console.error("SERVER asset stream failed", error.message);
      if (!res.destroyed && !res.headersSent) {
        res.status(502).end("SERVER asset stream failed");
      } else {
        res.destroy(error);
      }
    });
    return response.data.pipe(res);
  } catch (error) {
    if (localAssetRoot && error.code === "INVALID_ASSET_PATH") {
      return res.status(400).json({ error: "Invalid asset path" });
    }
    if (localAssetRoot && ["ENOENT", "ENOTDIR"].includes(error.code)) {
      return res.status(404).json({ error: "Asset not found" });
    }
    console.error("SERVER asset proxy failed", error.message);
    return res.status(502).json({ error: "SERVER asset server unavailable" });
  }
};

const getLocalAssetRoots = () => {
  const configuredRoots = assetStorageConnections.getConfiguredStorageRoots();
  const allowLocalTestStorage =
    process.env.NODE_ENV === "test" &&
    process.env.ASSET_UPLOAD_ALLOW_LOCAL_TEST_STORAGE === "true";
  if (process.platform === "darwin" && !configuredRoots.assetsRoot && !allowLocalTestStorage) return [];
  if (process.env.NODE_ENV !== "production" && !configuredRoots.assetsRoot && !allowLocalTestStorage) return [];
  return assetThumbnails.getOriginalAssetStorageRoots();
};

const getLocalAssetRoot = (relativePath) => {
  const roots = getLocalAssetRoots();
  if (!relativePath) return roots[0] || null;
  const normalizedPath = String(relativePath).replace(/\\/g, "/").replace(/^\/+/, "");
  const matchingRoots = roots.filter((root) => {
    const candidate = path.resolve(root, ...normalizedPath.split("/"));
    const relative = path.relative(path.resolve(root), candidate);
    return relative && relative !== ".." && !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative) && fs.existsSync(candidate);
  });
  return matchingRoots[0] || null;
};

const filesAssetHandler = createAssetServingHandler({
  getAssetRoot: getLocalAssetRoots,
  getAssetPath: (req) => decodeURIComponent(String(req.path || "").replace(/^\/+/, "")),
  getRemotePath: (assetPath) => `/api/files/${encodeAssetPath(assetPath)}`,
  proxyHandler: (req, res, upstreamPath, options) => proxyPc2AssetRequest(
    req,
    res,
    upstreamPath,
    { ...options, authorization: req.serverAssetAuthorization }
  ),
});

const thumbnailAssetHandler = createAssetServingHandler({
  getAssetRoot: getLocalAssetRoots,
  getAssetPath: (req) => req.query.file,
  getRemotePath: () => "/api/thumbnail",
  proxyHandler: proxyPc2AssetRequest,
  immutableVersions: true,
});

const brandingAssetHandler = createAssetServingHandler({
  getAssetRoot: (assetPath) => brandingLogoStorage.getAssetDirectory(assetPath, getBrandingConfig()),
  getAssetPath: (req) => decodeURIComponent(String(req.path || "").replace(/^\/+/, "")),
  getRemotePath: (assetPath) => `/api/files/branding/${encodeAssetPath(assetPath)}`,
  proxyHandler: proxyPc2AssetRequest,
});

const persistEpsThumbnailIfMissing = async (imageRow) => {
  if (!imageRow || !imageRow.filename) {
    return false;
  }

  const originalRoot = assetThumbnails.getOriginalAssetStorageRoot(imageRow.filename);
  const originalFilePath = path.resolve(originalRoot, String(imageRow.filename).replace(/^\/+/, ""));
  if (!fs.existsSync(originalFilePath) || path.extname(originalFilePath).toLowerCase() !== ".eps") {
    return false;
  }

  const expectedThumbnailPath = buildGeneratedThumbnailPath(originalFilePath, ".jpg");
  const relativeFromUploads = path.relative(originalRoot, expectedThumbnailPath).replace(/\\/g, "/");
  const thumbnailUrl = `/api/thumbnail?file=${encodeURIComponent(relativeFromUploads)}`;

  if (fs.existsSync(expectedThumbnailPath)) {
    await pool.query(
      `UPDATE images SET thumbnail_status = 'COMPLETED', thumbnail_url = $1, thumbnail_generated_at = NOW(), thumbnail_error = NULL WHERE id = $2`,
      [thumbnailUrl, imageRow.id]
    );
    return true;
  }

  try {
    const processor = processorFactory.getProcessor(originalFilePath);
    if (!processor || processor.name !== "EpsProcessor") {
      return false;
    }

    const result = await processor.process(originalFilePath, imageRow.id, null, {
      quality: 30,
      maxWidth: 1200,
      maxHeight: 1200,
    });

    if (result && result.success && result.thumbnailPath) {
      await pool.query(
        `UPDATE images SET thumbnail_status = 'COMPLETED', thumbnail_url = $1, thumbnail_generated_at = NOW(), thumbnail_error = NULL WHERE id = $2`,
        [thumbnailUrl, imageRow.id]
      );
      return true;
    }

    return false;
  } catch (err) {
    console.warn(`[EPS persistence fallback] Failed to regenerate thumbnail for asset ${imageRow.id}: ${err.message}`);
    return false;
  }
};

const resolveOriginalEpsFromThumbnailPath = (thumbnailPath) => {
  try {
    if (!thumbnailPath) {
      return null;
    }

    const uploadsRoot = assetThumbnails.getOriginalAssetStorageRoot(thumbnailPath);
    const absoluteThumbPath = path.resolve(uploadsRoot, String(thumbnailPath).replace(/^\/+/, ""));
    if (!fs.existsSync(absoluteThumbPath)) {
      return null;
    }

    const boxDir = path.dirname(absoluteThumbPath);
    const thumbStem = path.basename(absoluteThumbPath, path.extname(absoluteThumbPath));
    const normalizedStems = new Set([
      thumbStem,
      thumbStem.replace(/^thumbnail-/, ""),
      thumbStem.replace(/-thumb$/, ""),
      thumbStem.replace(/^thumbnail-/, "").replace(/-thumb$/, ""),
    ]);

    for (const statusDir of ["Pending", "Approved", "Rejected"]) {
      const statusPath = path.resolve(uploadsRoot, path.dirname(path.relative(uploadsRoot, boxDir)), statusDir);
      if (!fs.existsSync(statusPath)) {
        continue;
      }

      for (const candidateStem of normalizedStems) {
        const epsPath = path.join(statusPath, `${candidateStem}.eps`);
        if (fs.existsSync(epsPath)) {
          return epsPath;
        }
      }
    }

    const baseDir = path.resolve(uploadsRoot, path.dirname(path.relative(uploadsRoot, boxDir)));
    for (const candidateStem of normalizedStems) {
      for (const statusDir of ["Pending", "Approved", "Rejected"]) {
        const epsPath = path.join(baseDir, statusDir, `${candidateStem}.eps`);
        if (fs.existsSync(epsPath)) {
          return epsPath;
        }
      }
    }

    return null;
  } catch (err) {
    console.warn(`[EPS persistence fallback] Failed to resolve original EPS from thumbnail path: ${err.message}`);
    return null;
  }
};

const backfillPendingEpsThumbnails = async () => {
  try {
    const result = await pool.query(
      `SELECT id, filename, thumbnail_status, thumbnail_url FROM images WHERE lower(filename) LIKE '%.eps' AND (thumbnail_status IS NULL OR thumbnail_status IN ('pending', 'RETRYING', 'FAILED')) ORDER BY id DESC`
    );

    for (const imageRow of result.rows) {
      const generated = await persistEpsThumbnailIfMissing(imageRow);
      if (generated) {
        console.log(`[EPS persistence fallback] Saved thumbnail for asset ${imageRow.id}`);
      }
    }
  } catch (err) {
    console.warn(`[EPS persistence fallback] Failed to backfill EPS thumbnails: ${err.message}`);
  }
};

const streamImageFile = async (req, res, absolutePath, { bypassProcessing = false } = {}) => {
  if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
    return res.status(404).json({ error: "Image not found" });
  }

  const ext = path.extname(absolutePath).toLowerCase();
  if (!SUPPORTED_IMAGE_EXTENSIONS.includes(ext)) {
    if (req.query.download === "true") {
      const downloadContentType = {
        ".eps": "application/postscript",
        ".psd": "image/vnd.adobe.photoshop",
        ".psb": "image/vnd.adobe.photoshop",
        ".ai": "application/postscript",
      }[ext] || "application/octet-stream";
      res.type(downloadContentType);
      res.set("Content-Disposition", `attachment; filename="${path.basename(absolutePath)}"`);
      const readStream = fs.createReadStream(absolutePath);
      readStream.on("error", () => {
        if (!res.destroyed && !res.headersSent) {
          res.status(500).send("Failed to read image");
        }
      });
      return readStream.pipe(res);
    }

    return res.status(400).json({ error: "Unsupported image preview format" });
  }

  const contentType = IMAGE_CONTENT_TYPES[ext] || "application/octet-stream";
  if (req.query.download === "true") {
    res.set("Content-Disposition", `attachment; filename="${path.basename(absolutePath)}"`);
  }
  const qualityValue = Number(req.query.quality || 100);
  const normalizedQuality = Number.isFinite(qualityValue)
    ? Math.min(100, Math.max(10, qualityValue))
    : 100;

  if (!bypassProcessing && (req.query.quality !== undefined || req.query.watermark === "true") && [".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
    try {
      // Get metadata first for both resizing and watermark processing
      const isThumbnail = String(absolutePath || '').includes('thumbnail');
      const baseMetadata = await sharp(absolutePath).metadata();
      
      let transformer = sharp(absolutePath).rotate();

      // Standardize thumbnail dimensions to 1200x720px max (for thumbnails)
      // If smaller, keep original; if larger, resize to fit
      let finalWidth = baseMetadata.width || 800;
      let finalHeight = baseMetadata.height || Math.round((finalWidth * 3) / 4);
      
      if (isThumbnail) {
        const maxWidth = 1200;
        const maxHeight = 720;
        const currentWidth = baseMetadata.width || maxWidth;
        const currentHeight = baseMetadata.height || maxHeight;
        
        // Only resize if image is larger than target dimensions
        if (currentWidth > maxWidth || currentHeight > maxHeight) {
          transformer = transformer.resize(maxWidth, maxHeight, {
            fit: 'inside',
            withoutEnlargement: true
          });
          // Update final dimensions to reflect the resize
          const resizeRatio = Math.min(maxWidth / currentWidth, maxHeight / currentHeight);
          finalWidth = Math.round(currentWidth * resizeRatio);
          finalHeight = Math.round(currentHeight * resizeRatio);
        }
      }

      if (req.query.watermark === "true") {
        const brandingConfig = getBrandingConfig();
        try {
          const imgWidth = finalWidth;
          const imgHeight = finalHeight;
          
          const logoCandidate = (brandingConfig && (brandingConfig.watermarkLogo || brandingConfig.logo)) || "/branding/logo.png";
          const faviconCandidate = (brandingConfig && (brandingConfig.watermarkFavicon || brandingConfig.favicon)) || "/branding/favicon.png";
          const normalizeCandidate = (c) => normalizeBrandingAssetPath(c);
          const logoPath = brandingLogoStorage.getBrandingAssetFilePath(logoCandidate)
            || path.join(__dirname, "uploads", normalizeCandidate(logoCandidate));
          const faviconPath = brandingLogoStorage.getBrandingAssetFilePath(faviconCandidate)
            || path.join(__dirname, "uploads", normalizeCandidate(faviconCandidate));

          let logoBase64 = null;
          let logoSize = Math.max(48, Math.round(imgWidth * 0.08));
          if (fs.existsSync(logoPath)) {
            try {
              const logoBuf = await sharp(logoPath).resize({ width: logoSize, withoutEnlargement: true }).png().toBuffer();
              logoBase64 = logoBuf.toString("base64");
            } catch (err) {
              console.warn("Failed to prepare logo for watermark pattern", err.message || err);
              logoBase64 = null;
            }
          }

          let faviconBase64 = null;
          let faviconSize = Math.max(32, Math.round(imgWidth * 0.05));
          if (fs.existsSync(faviconPath)) {
            try {
              const favBuf = await sharp(faviconPath).resize({ width: faviconSize, withoutEnlargement: true }).png().toBuffer();
              faviconBase64 = favBuf.toString("base64");
            } catch (err) {
              console.warn("Failed to prepare favicon for watermark pattern", err.message || err);
              faviconBase64 = null;
            }
          }

          // Create diagonal pattern alternating between logo and favicon
          let patternElements = '';
          if (logoBase64 || faviconBase64) {
            const spacing = Math.round(imgWidth * 0.15);  // Reduced spacing for 30% more density
            const diagSpacing = Math.round(spacing * Math.sqrt(2));  // Diagonal spacing
            let alternateCount = 0;
            
            // Create diagonal lines going from top-left to bottom-right
            for (let offset = -imgHeight; offset < imgWidth + imgHeight; offset += diagSpacing) {
              for (let step = 0; step < (imgWidth + imgHeight) / spacing; step++) {
                const x = offset + step * spacing;
                const y = step * spacing;
                
                if (x >= 0 && x < imgWidth && y >= 0 && y < imgHeight) {
                  // Alternate between logo and favicon
                  if (alternateCount % 2 === 0 && logoBase64) {
                    patternElements += `<image x='${Math.round(x)}' y='${Math.round(y)}' width='${logoSize}' height='${logoSize}' href='data:image/png;base64,${logoBase64}' opacity='0.75'/>`;
                  } else if (faviconBase64) {
                    patternElements += `<image x='${Math.round(x)}' y='${Math.round(y)}' width='${faviconSize}' height='${faviconSize}' href='data:image/png;base64,${faviconBase64}' opacity='0.80'/>`;
                  }
                  alternateCount++;
                }
              }
            }
          }

          const svg = `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns='http://www.w3.org/2000/svg' width='${imgWidth}' height='${imgHeight}'>
  <!-- Diagonal logo and favicon pattern -->
  <g opacity='0.8'>
    ${patternElements}
  </g>
</svg>`;
          const watermarkBuffer = Buffer.from(svg);
          transformer = transformer.composite([{ input: watermarkBuffer, blend: "over" }]);
        } catch (err) {
          console.warn("Watermark generation failed, using original asset preview:", err.message || err);
        }
      }

      if (req.query.watermark === "true") {
        res.set("Cache-Control", "no-cache, no-store, must-revalidate");
        res.set("Pragma", "no-cache");
        res.set("Expires", "0");
      }

      if (ext === ".png") {
        transformer = transformer.png({ quality: normalizedQuality, compressionLevel: 9 });
        res.type("image/png");
      } else if (ext === ".webp") {
        transformer = transformer.webp({ quality: normalizedQuality });
        res.type("image/webp");
      } else {
        transformer = transformer.jpeg({ quality: normalizedQuality });
        res.type("image/jpeg");
      }

      try {
        const buffer = await transformer.toBuffer();
        return res.send(buffer);
      } catch (err) {
        console.warn("Watermarked render failed, retrying without watermark:", err.message || err);
        const fallback = sharp(absolutePath).rotate();
        if (ext === ".png") {
          fallback.png({ quality: normalizedQuality, compressionLevel: 9 });
        } else if (ext === ".webp") {
          fallback.webp({ quality: normalizedQuality });
        } else {
          fallback.jpeg({ quality: normalizedQuality });
        }
        const fallbackBuffer = await fallback.toBuffer();
        return res.send(fallbackBuffer);
      }
    } catch (err) {
      console.error("Processed upload error", err);
      return res.status(500).send("Failed to generate processed image");
    }
  }

  res.type(contentType);
  const readStream = fs.createReadStream(absolutePath);
  readStream.on("error", () => {
    if (!res.headersSent) {
      res.status(500).send("Failed to read image");
    }
  });
  return readStream.pipe(res);
};

app.use("/api/files/branding", brandingAssetHandler);
app.use("/api/files", async (req, res, next) => {
  try {
    const relativePath = decodeURIComponent(String(req.path || "").replace(/^\/+/, "")).replace(/\\/g, "/");
    const imageResult = await pool.query(
      `SELECT uploaded_by, status FROM images WHERE filename = $1 LIMIT 1`,
      [relativePath]
    );
    const image = imageResult.rows[0];
    if (!image) return next();
    const isPublicAsset = ["approved", "published", "live"].includes(
      String(image.status || "").toLowerCase()
    );
    const authorization = await prepareRemoteAssetFileAuthorization({
      getRequesterId: () => req.user?.id,
      isPublic: isPublicAsset,
      authorizeLocal: () => authorizeAssetOwnerOrAdmin(req, res, image),
      getAuthorization: assetThumbnails.getRemoteAssetAuthorization,
    });
    if (!authorization.authorized) {
      if (!res.headersSent) return res.status(404).json({ error: "Asset not found" });
      return undefined;
    }
    req.serverAssetAuthorization = authorization.authorization;
    return next();
  } catch (error) {
    console.error("Asset file authorization failed.");
    return res.status(error.statusCode || 500).json({
      error: error.statusCode === 503
        ? "Private SERVER asset access is temporarily unavailable."
        : "Unable to authorize asset file access",
    });
  }
});
app.use("/api/files", filesAssetHandler);

app.get("/api/images/:imageId", async (req, res) => {
  const { imageId } = req.params;
  if (!/^[A-Za-z0-9_-]+$/.test(imageId)) {
    return res.status(400).json({ error: "Invalid image ID" });
  }

  try {
    const imageResult = await pool.query(
      `SELECT i.filename, i.uploaded_by, i.status, t.status AS generated_thumbnail_status, t.format
       FROM images i
       LEFT JOIN asset_thumbnail_metadata t ON t.asset_id = i.id
       WHERE i.id = $1`,
      [imageId]
    );
    const image = imageResult.rows[0];
    const storedFilename = String(image?.filename || "")
      .trim()
      .replace(/\\/g, "/");

    if (!storedFilename) {
      return res.status(404).json({ error: "Image not found" });
    }
    if (!(await authorizeAssetOwnerOrAdmin(req, res, image))) {
      if (!res.headersSent) return res.status(404).json({ error: "Image not found" });
      return undefined;
    }

    if (
      !req.headers.range &&
      req.query.original !== "true" &&
      image.generated_thumbnail_status === "READY" &&
      image.format === "webp"
    ) {
      return res.redirect(302, `/api/assets/${encodeURIComponent(imageId)}/thumbnail`);
    }

    const assetPath = storedFilename
      .replace(/^\/+/, "")
      .replace(/^uploads\//, "")
      .replace(/^api\/files\//, "");

    const extension = path.extname(storedFilename).toLowerCase();
    const canOptimizeImage =
      !req.headers.range && SHARP_RASTER_PREVIEW_EXTENSIONS.has(extension);
    const proportionalDetailPreview = req.query.previewScale === "0.2" && canOptimizeImage;

    return proxyPc2AssetRequest(
      req,
      res,
      `/api/files/${encodeAssetPath(assetPath)}`,
      {
        localAssetPath: assetPath,
        processImage: canOptimizeImage,
        watermark: req.query.watermark === "true",
        scaleFactor: proportionalDetailPreview ? 0.2 : undefined,
        outputFormat: proportionalDetailPreview ? "jpeg" : undefined,
        strictImageProcessing: proportionalDetailPreview,
      }
    );
  } catch (error) {
    console.error("Failed to resolve image file", error.message || error);
    return res.status(500).json({ error: "Unable to load image" });
  }
});

const cleanCatalogPreviewCache = new Map();
const CLEAN_CATALOG_PREVIEW_CACHE_LIMIT = 24;
const cleanCatalogPreviewJobs = new Map();
const CLEAN_CATALOG_PREVIEW_CACHE_DIR = path.join(__dirname, "tmp", "catalog-preview-cache");

const renderCleanCatalogPreview = async ({ imageId, filename, extension, processor, cacheFilePath }) => {
      let temporarySourcePath = null;
  let temporaryCachePath = null;

      try {
        const sourcePath = filename.replace(/^\/+/, "").replace(/^uploads[\\/]+/i, "");
        const assetRoot = getLocalAssetRoot(sourcePath);
        let previewSourcePath;

        if (assetRoot) {
          previewSourcePath = await resolveAssetFile(assetRoot, sourcePath);
        } else {
          const assetServerOrigin = getAssetServerHttpOrigin();

          const temporaryDirectory = path.join(__dirname, "tmp", "catalog-previews");
          await fs.promises.mkdir(temporaryDirectory, { recursive: true });
          temporarySourcePath = path.join(temporaryDirectory, `${imageId}-${crypto.randomUUID()}${extension}`);
          const sourceResponse = await axios.get(
            `${assetServerOrigin}/api/files/${encodeAssetPath(sourcePath)}`,
            {
              responseType: "stream",
              decompress: false,
              timeout: 120000,
              validateStatus: () => true,
            }
          );
          if (sourceResponse.status < 200 || sourceResponse.status >= 300) {
            sourceResponse.data.destroy();
            const error = new Error("Preview source unavailable");
            error.statusCode = sourceResponse.status;
            throw error;
          }
          const maxSourceBytes = 512 * 1024 * 1024;
          const declaredSize = Number(sourceResponse.headers["content-length"] || 0);
          if (declaredSize > maxSourceBytes) {
            sourceResponse.data.destroy();
            const error = new Error("Preview source exceeds the 512 MB limit");
            error.statusCode = 413;
            throw error;
          }

          let receivedBytes = 0;
          const sizeGuard = new Transform({
            transform(chunk, encoding, callback) {
              receivedBytes += chunk.length;
              if (receivedBytes > maxSourceBytes) {
                const error = new Error("Preview source exceeds the 512 MB limit");
                error.statusCode = 413;
                callback(error);
                return;
              }
              callback(null, chunk);
            },
          });
          await pipeline(sourceResponse.data, sizeGuard, fs.createWriteStream(temporarySourcePath));
        }

        const extractedPreview = await processor.extractPreview(previewSourcePath || temporarySourcePath);
        const sourceMetadata = await sharp(extractedPreview).metadata();
        if (!hasMeaningfulPreviewDimensions(sourceMetadata.width, sourceMetadata.height)) {
          const error = new Error(
            `Extracted preview is too small to be a valid stock asset (minimum ${MIN_ASSET_PREVIEW_DIMENSION} px on the long side and ${MIN_ASSET_PREVIEW_SHORT_DIMENSION} px on the short side).`
          );
          error.statusCode = 422;
          throw error;
        }
        const sourceDimensions = await getAssetSourceDimensions(
          previewSourcePath || temporarySourcePath,
          extension
        );
        const dimensions = getProportionalPreviewDimensions(sourceDimensions || sourceMetadata, 0.2);
        const generatedPreview = await sharp(extractedPreview, { failOn: "none" })
          .rotate()
          .resize({ ...dimensions, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 63 })
          .toBuffer();
        const generatedMetadata = await sharp(generatedPreview).metadata();
        if (!hasMeaningfulPreviewDimensions(generatedMetadata.width, generatedMetadata.height)) {
          const error = new Error(
            `Generated preview is too small to be a valid stock asset (minimum ${MIN_ASSET_PREVIEW_DIMENSION} px on the long side and ${MIN_ASSET_PREVIEW_SHORT_DIMENSION} px on the short side).`
          );
          error.statusCode = 422;
          throw error;
        }
        await fs.promises.mkdir(path.dirname(cacheFilePath), { recursive: true });
        temporaryCachePath = `${cacheFilePath}.${crypto.randomUUID()}.tmp`;
        await fs.promises.writeFile(temporaryCachePath, generatedPreview);
        await fs.promises.rename(temporaryCachePath, cacheFilePath);
        temporaryCachePath = null;
        return generatedPreview;
      } finally {
        if (temporarySourcePath) {
          await fs.promises.unlink(temporarySourcePath).catch(() => {});
        }
        if (temporaryCachePath) {
          await fs.promises.unlink(temporaryCachePath).catch(() => {});
        }
      }
    };

    app.get("/api/catalog-preview/:imageId", async (req, res, next) => {
      try {
        const { imageId } = req.params;
        if (!/^\d+$/.test(imageId)) {
          return res.status(400).json({ error: "Invalid image ID" });
        }

        const imageResult = await pool.query(
          `SELECT filename, thumbnail_generated_at, status, uploaded_by
           FROM images
           WHERE id = $1`,
          [imageId]
        );
        const image = imageResult.rows[0];
        if (!image?.filename) {
          return res.status(404).json({ error: "Image not found" });
        }

        req.catalogPreviewImage = image;
        const isPublicAsset = ["approved", "published", "live"].includes(
          String(image.status || "").trim().toLowerCase()
        );
        res.set("Cache-Control", isPublicAsset ? "public, max-age=300" : "private, no-store");
        if (!isPublicAsset) {
          try {
            const authHeader = req.headers.authorization || "";
            const token = authHeader.startsWith("Bearer ")
              ? authHeader.slice(7)
              : String(req.cookies?.authToken || "");
            if (!token) return res.status(401).json("Access denied");

            const decoded = verifyJwtToken(token);
            const userResult = await pool.query(
              `SELECT role, status FROM users WHERE id = $1`,
              [decoded.user]
            );
            const user = userResult.rows[0];
            if (!user || ["inactive", "disabled", "blocked"].includes(String(user.status || "").toLowerCase())) {
              return res.status(403).json("Invalid user");
            }
            if (
              String(user.role || "").toLowerCase() !== "admin" &&
              String(decoded.user) !== String(image.uploaded_by)
            ) {
              return res.status(403).json("You can only preview your own assets");
            }

            req.user = { id: decoded.user, role: user.role };
            return next();
          } catch (error) {
            return res.status(401).json("Invalid token");
          }
        }
        return next();
      } catch (error) {
        console.error("Failed to authorize catalog preview", error.message || error);
        return res.status(500).json({ error: "Unable to generate asset preview" });
      }
    }, async (req, res) => {
      try {
        const image = req.catalogPreviewImage;
        const filename = String(image.filename).replace(/\\/g, "/");
        const extension = path.extname(filename).toLowerCase();
        if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".tif", ".tiff"].includes(extension)) {
          const sourcePath = filename
            .replace(/^\/+/, "")
            .replace(/^uploads[\\/]+/i, "")
            .replace(/^api\/files\//i, "");
          return proxyPc2AssetRequest(
            req,
            res,
            `/api/files/${encodeAssetPath(sourcePath)}`,
            {
            localAssetPath: sourcePath,
            processImage: true,
            watermark: req.query.watermark === "true",
              scaleFactor: 0.2,
              outputFormat: req.query.watermark === "true" ? "jpeg" : "webp",
              strictImageProcessing: true,
            }
          );
        }

        const processor = processorFactory.getProcessor(filename);
        if (!processor || ![".ai", ".eps", ".psd", ".psb"].includes(extension)) {
          return res.status(415).json({ error: "Unsupported preview format" });
        }

        const imageId = req.params.imageId;
        const cacheKey = `${imageId}:${filename}:${image.thumbnail_generated_at || ""}`;
        const diskCacheName = `${crypto.createHash("sha256").update(cacheKey).digest("hex")}.webp`;
        const cacheFilePath = path.join(CLEAN_CATALOG_PREVIEW_CACHE_DIR, diskCacheName);
        let cleanPreview = cleanCatalogPreviewCache.get(cacheKey);
        if (cleanPreview) {
          cleanCatalogPreviewCache.delete(cacheKey);
          cleanCatalogPreviewCache.set(cacheKey, cleanPreview);
        } else {
          try {
            cleanPreview = await fs.promises.readFile(cacheFilePath);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }

          if (!cleanPreview) {
            let renderJob = cleanCatalogPreviewJobs.get(cacheKey);
            if (!renderJob) {
              renderJob = renderCleanCatalogPreview({ imageId, filename, extension, processor, cacheFilePath });
              cleanCatalogPreviewJobs.set(cacheKey, renderJob);
            }

            try {
              cleanPreview = await renderJob;
            } finally {
              if (cleanCatalogPreviewJobs.get(cacheKey) === renderJob) {
                cleanCatalogPreviewJobs.delete(cacheKey);
              }
            }
          }

          cleanCatalogPreviewCache.set(cacheKey, cleanPreview);
          while (cleanCatalogPreviewCache.size > CLEAN_CATALOG_PREVIEW_CACHE_LIMIT) {
            cleanCatalogPreviewCache.delete(cleanCatalogPreviewCache.keys().next().value);
          }
        }

        const requestedQuality = Number(req.query.quality ?? 50);
        const quality = Number.isFinite(requestedQuality)
          ? Math.min(100, Math.max(10, requestedQuality))
          : 50;
        const outputBuffer = req.query.watermark === "true"
          ? await applyWatermarkToBuffer(cleanPreview, { quality })
          : await sharp(cleanPreview).webp({ quality }).toBuffer();

        res.set("Content-Type", req.query.watermark === "true" ? "image/jpeg" : "image/webp");
        return res.send(outputBuffer);
      } catch (error) {
        console.error("Failed to generate catalog preview", error.message || error);
        return res.status(error.statusCode || (isUnsupportedPreviewError(error) ? 415 : 422))
          .json({ error: "Unable to generate asset preview" });
      }
    });
app.get("/uploads/processed", async (req, res) => {
  const { file, quality, watermark } = req.query;
  if (!file) {
    return res.status(400).send("Missing file parameter");
  }

  const parsedQuality = Number(quality || 50);
  const normalizedQuality = Number.isFinite(parsedQuality)
    ? Math.min(100, Math.max(10, parsedQuality))
    : 50;

  const rawFile = String(file || "").trim();
  const strippedFile = rawFile
    .replace(/^\/+/, "")
    .replace(/^uploads[\\/]+/, "");
  const normalizedPath = path.normalize(strippedFile);
  const uploadsRoot = assetThumbnails.getOriginalAssetStorageRoot(normalizedPath);
  const imagePath = path.resolve(uploadsRoot, normalizedPath);
  const uploadsRootResolved = path.resolve(uploadsRoot);
  const relativeToUploads = path.relative(uploadsRootResolved, imagePath);

  if (
    !relativeToUploads ||
    relativeToUploads.startsWith("..") ||
    path.isAbsolute(normalizedPath)
  ) {
    return res.status(400).send("Invalid file path");
  }

  if (!fs.existsSync(imagePath)) {
    return res.status(404).send("File not found");
  }

  const ext = path.extname(imagePath).toLowerCase();
  const supportedFormats = [".jpg", ".jpeg", ".png", ".webp"]; 
  if (!supportedFormats.includes(ext)) {
    return res.sendFile(imagePath);
  }

  try {
    let transformer = sharp(imagePath).rotate();

    if (watermark === "true") {
      const brandingConfig = getBrandingConfig();

      try {
        const metadata = await transformer.metadata();
        const imgWidth = metadata.width || 800;
        const imgHeight = metadata.height || Math.round((imgWidth * 3) / 4);

        // Prefer explicit watermark text from branding config, otherwise fallback
        // Force watermark text and visual parameters
        const watermarkText = "GFXunlimit";

        // Visual tuning: rotation, text opacity, font sizing and pattern size
        const rotationAngle = -30; // diagonal tilt
        const textOpacity = 0.5; // 50% white
        const fontSize = Math.max(22, Math.round(imgWidth * 0.055));
        const patternSize = Math.max(fontSize * 10, 240);

        // Prefer watermark-specific files if provided, otherwise fall back to general branding
        // Resolve branding paths safely relative to uploads root
        const logoCandidate = (brandingConfig && (brandingConfig.watermarkLogo || brandingConfig.logo)) || "/branding/logo.png";
        const faviconCandidate = (brandingConfig && (brandingConfig.watermarkFavicon || brandingConfig.favicon)) || "/branding/favicon.png";
        const normalizeCandidate = (c) => normalizeBrandingAssetPath(c);
        const logoPath = brandingLogoStorage.getBrandingAssetFilePath(logoCandidate)
          || path.join(uploadsRoot, normalizeCandidate(logoCandidate));
        const faviconPath = brandingLogoStorage.getBrandingAssetFilePath(faviconCandidate)
          || path.join(uploadsRoot, normalizeCandidate(faviconCandidate));

        let logoBase64 = null;
        let logoWidth = Math.round(patternSize * 0.72);
        if (fs.existsSync(logoPath)) {
          try {
            const logoBuf = await sharp(logoPath).resize({ width: logoWidth, withoutEnlargement: true }).png().toBuffer();
            logoBase64 = logoBuf.toString('base64');
            // adjust height from actual metadata if possible
            const lm = await sharp(logoBuf).metadata();
            if (lm && lm.width && lm.height) {
              // scale height to keep aspect ratio within the tile
              const aspect = lm.height / lm.width;
              logoWidth = Math.round(Math.min(logoWidth, patternSize * 0.9));
            }
          } catch (err) {
            console.warn('Failed to prepare branding logo for watermark', err.message || err);
            logoBase64 = null;
          }
        }

        let favBase64 = null;
        let favSize = Math.max(20, Math.round(patternSize * 0.22));
        if (fs.existsSync(faviconPath)) {
          try {
            const favBuf = await sharp(faviconPath).resize({ width: favSize, withoutEnlargement: true }).png().toBuffer();
            favBase64 = favBuf.toString('base64');
          } catch (err) {
            console.warn('Failed to prepare favicon for watermark', err.message || err);
            favBase64 = null;
          }
        }

        const logoOpacity = 0.55;
        const favOpacity = 0.45;

        // Build SVG pattern: embed logo, favicon, and a diagonal brand text overlay so the watermark is clearly visible
        const svg = `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns='http://www.w3.org/2000/svg' width='${imgWidth}' height='${imgHeight}'>
  <defs>
    <filter id='softShadow' x='-20%' y='-20%' width='140%' height='140%'>
      <feDropShadow dx='0' dy='0' stdDeviation='4' flood-color='rgba(0,0,0,0.45)'/>
    </filter>
  </defs>
  <g transform='rotate(-30 ${imgWidth / 2} ${imgHeight / 2})' opacity='0.82'>
    ${logoBase64 ? `<image x='${Math.round(imgWidth * 0.18)}' y='${Math.round(imgHeight * 0.18)}' width='${Math.max(120, Math.round(imgWidth * 0.18))}' height='${Math.max(120, Math.round(imgWidth * 0.18))}' href='data:image/png;base64,${logoBase64}' />` : ''}
    <text x='${Math.round(imgWidth * 0.08)}' y='${Math.round(imgHeight * 0.74)}' fill='rgba(255,255,255,0.9)' stroke='rgba(0,0,0,0.35)' stroke-width='3' font-size='${Math.max(110, Math.round(imgWidth * 0.12))}' font-weight='800' font-family='Arial, Helvetica, sans-serif' letter-spacing='3' filter='url(#softShadow)'>GFXunlimit</text>
  </g>
</svg>`;

        const watermarkBuffer = Buffer.from(svg);
        try {
          transformer = transformer.composite([{ input: watermarkBuffer, blend: 'over' }]);
        } catch (err) {
          console.warn("Watermark composition failed, falling back to original image:", err.message || err);
        }
      } catch (err) {
        console.error("Watermark generation failed", err);
      }
    }

    if (watermark === "true") {
      // Disable caching for watermarked images so updates appear immediately
      res.set("Cache-Control", "no-cache, no-store, must-revalidate");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
    }

    if (ext === ".png") {
      transformer = transformer.png({ quality: normalizedQuality, compressionLevel: 9 });
      res.type("image/png");
    } else if (ext === ".webp") {
      transformer = transformer.webp({ quality: normalizedQuality });
      res.type("image/webp");
    } else {
      transformer = transformer.jpeg({ quality: normalizedQuality });
      res.type("image/jpeg");
    }

    try {
      const buffer = await transformer.toBuffer();
      return res.send(buffer);
    } catch (err) {
      console.warn("Watermarked render failed, retrying without watermark:", err.message || err);
      const fallback = sharp(imagePath).rotate();
      if (ext === ".png") {
        fallback.png({ quality: normalizedQuality, compressionLevel: 9 });
      } else if (ext === ".webp") {
        fallback.webp({ quality: normalizedQuality });
      } else {
        fallback.jpeg({ quality: normalizedQuality });
      }
      const fallbackBuffer = await fallback.toBuffer();
      return res.send(fallbackBuffer);
    }
  } catch (err) {
    console.error("Processed upload error", err);
    res.status(500).send("Failed to generate processed image");
  }
});

// Scheduled emails runner (checks DB every minute)
let promotionNewsletterSchemaReady = false;
try {
  const cron = require('node-cron');
  const {
    processDueScheduledBlogs,
    processDueScheduledEmails,
    processDueDailyReportSchedules,
  } = require('./email/scheduler');

  const runScheduledCheck = async () => {
    try {
      await processDueScheduledBlogs({ poolRef: pool, now: new Date() });
      await processDueScheduledEmails({ poolRef: pool, now: new Date() });
      if (promotionNewsletterSchemaReady) {
        await processDuePromotionNewsletters({
          poolRef: pool,
          now: new Date(),
          attachmentStorageDirectory: getNewsletterAttachmentDirectory
        });
      }
      await processDueDailyReportSchedules({ poolRef: pool, now: new Date() });
      await sendDailyWebsiteSummary({ poolRef: pool, now: new Date() });
    } catch (err) {
      console.error('Scheduled email runner startup check failed', err);
    }
  };

  if (process.env.DISABLE_EMAIL_SCHEDULER === 'true') {
    console.log('Email scheduler disabled by DISABLE_EMAIL_SCHEDULER');
  } else {
    let lastRunAt = null;
    cron.schedule('* * * * *', async () => {
      try {
        const now = new Date();
        if (lastRunAt && now.getTime() - lastRunAt.getTime() < 60000) {
          return;
        }
        lastRunAt = now;
        await processDueScheduledBlogs({ poolRef: pool, now });
        await processDueScheduledEmails({ poolRef: pool, now });
        if (promotionNewsletterSchemaReady) {
          await processDuePromotionNewsletters({
            poolRef: pool,
            now,
            attachmentStorageDirectory: getNewsletterAttachmentDirectory
          });
        }
        await processDueDailyReportSchedules({ poolRef: pool, now });
        await sendDailyWebsiteSummary({ poolRef: pool, now });
      } catch (err) {
        console.error('Scheduled email runner error', err);
      }
    });

    runScheduledCheck();
  }
} catch (err) {
  console.warn('Cron setup skipped', err.message || err);
}

const syncFlashSaleStatuses = async (poolRef = pool) => {
  const istToday = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date";
  await poolRef.query(
    `UPDATE flash_sales
     SET status = 'expired', updated_at = NOW()
     WHERE LOWER(BTRIM(COALESCE(status, ''))) IN ('scheduled', 'running')
       AND end_date IS NOT NULL
       AND end_date < ${istToday}`
  );
  await poolRef.query(
    `UPDATE flash_sales
     SET status = 'running', updated_at = NOW()
     WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'scheduled'
       AND start_date IS NOT NULL
       AND start_date <= ${istToday}
       AND (end_date IS NULL OR end_date >= ${istToday})`
  );
};

const syncContributorOfferStatuses = async (poolRef = pool) => {
  const istToday = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date";
  await poolRef.query(
    `UPDATE marketing_campaigns
     SET status = 'expired', updated_at = NOW()
     WHERE campaign_type = 'contributor_offer'
       AND LOWER(BTRIM(COALESCE(status, ''))) IN ('planned', 'scheduled', 'active')
       AND end_date IS NOT NULL
       AND end_date <= ${istToday}`
  );
  await poolRef.query(
    `UPDATE marketing_campaigns
     SET status = 'active', updated_at = NOW()
     WHERE campaign_type = 'contributor_offer'
       AND LOWER(BTRIM(COALESCE(status, ''))) = 'scheduled'
       AND start_date <= ${istToday}
       AND (end_date IS NULL OR end_date > ${istToday})`
  );
};

const syncContributorOfferApplicationStatuses = async (poolRef = pool) => {
  const istToday = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date";
  await poolRef.query(
    `WITH application_progress AS (
       SELECT
         applications.id,
         campaigns.end_date,
         CASE
           WHEN campaigns.metadata->>'eligibility_requirement_value' ~ '^\\d+(\\.\\d+)?$'
             THEN (campaigns.metadata->>'eligibility_requirement_value')::numeric
           ELSE NULL
         END AS target_value,
         CASE campaigns.metadata->>'eligibility_requirements'
           WHEN 'uploads' THEN (
             SELECT COUNT(*)::numeric
             FROM images
             WHERE images.uploaded_by = applications.contributor_id
               AND images.id > applications.baseline_asset_id
           )
           WHEN 'downloads' THEN (
             SELECT COUNT(*)::numeric
             FROM downloads
             JOIN images ON images.id = downloads.image_id
             WHERE images.uploaded_by = applications.contributor_id
               AND downloads.downloaded_at > applications.created_at
           )
           WHEN 'earnings' THEN (
             SELECT COALESCE(SUM(earnings.amount), 0)::numeric
             FROM earnings
             WHERE earnings.contributor_id = applications.contributor_id
               AND earnings.status <> 'rejected'
               AND earnings.created_at > applications.created_at
           )
           ELSE 0::numeric
         END AS progress_value
       FROM contributor_offer_applications applications
       JOIN marketing_campaigns campaigns ON campaigns.id = applications.offer_id
       WHERE campaigns.campaign_type = 'contributor_offer'
         AND applications.status = 'pending'
     )
     UPDATE contributor_offer_applications applications
     SET status = CASE
       WHEN application_progress.target_value > 0
         AND application_progress.progress_value >= application_progress.target_value THEN 'completed'
       WHEN application_progress.end_date IS NOT NULL
         AND application_progress.end_date <= ${istToday} THEN 'ended'
       ELSE applications.status
     END
     FROM application_progress
     WHERE applications.id = application_progress.id
       AND (
         (
           application_progress.target_value > 0
           AND application_progress.progress_value >= application_progress.target_value
         )
         OR (
           application_progress.end_date IS NOT NULL
           AND application_progress.end_date <= ${istToday}
         )
       )`
  );
};

const isValidDateOnly = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  return parsedDate.getUTCFullYear() === year
    && parsedDate.getUTCMonth() === month - 1
    && parsedDate.getUTCDate() === day;
};

const validateContributorOfferDates = (data) => {
  if (!isValidDateOnly(data.start_date)) {
    return "Contributor Offers require a valid start date.";
  }
  if (data.end_date && !isValidDateOnly(data.end_date)) {
    return "Offer end date must be a valid date.";
  }
  if (data.end_date && data.end_date < data.start_date) {
    return "Offer end date must be on or after the start date.";
  }
  return null;
};

const getContributorOfferStatusForSave = (status) => {
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (normalizedStatus === "draft" || normalizedStatus === "planned") return "planned";
  if (normalizedStatus === "ended" || normalizedStatus === "expired") return "expired";
  return "scheduled";
};

const validateScheduledFlashSale = async (status, startDate) => {
  if (String(status || '').trim().toLowerCase() !== 'scheduled') return null;
  const dateValue = String(startDate || '');
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  if (!dateParts) return 'Scheduled Flash Sales must have a start date later than today.';
  const [year, month, day] = dateParts.slice(1).map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    parsedDate.getUTCFullYear() !== year
    || parsedDate.getUTCMonth() !== month - 1
    || parsedDate.getUTCDate() !== day
  ) {
    return 'Scheduled Flash Sales must have a valid start date later than today.';
  }
  const result = await pool.query(
    "SELECT $1::date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date AS is_future",
    [dateValue]
  );
  return result.rows[0]?.is_future ? null : 'Scheduled Flash Sales must have a start date later than today.';
};

try {
  const cron = require('node-cron');
  cron.schedule('* * * * *', async () => {
    try {
      await syncFlashSaleStatuses();
      await syncContributorOfferStatuses();
      await syncContributorOfferApplicationStatuses();
    } catch (err) {
      console.error('Promotion status scheduler error:', err);
    }
  });
  Promise.all([
    syncFlashSaleStatuses(),
    syncContributorOfferStatuses(),
    syncContributorOfferApplicationStatuses()
  ]).catch((err) => {
    console.error('Promotion startup status sync failed:', err);
  });
} catch (err) {
  console.warn('Flash Sale scheduler setup skipped', err.message || err);
}

// Currency exchange rate scheduler (runs daily at 10 AM)
try {
  const cron = require('node-cron');
  const { updateCurrencyRates } = require('./currency/currencyScheduler');

  if (process.env.DISABLE_CURRENCY_SCHEDULER === 'true') {
    console.log('Currency scheduler disabled by DISABLE_CURRENCY_SCHEDULER');
  } else {
    // Schedule for 10:00 AM every day (0 10 * * *)
    cron.schedule('0 10 * * *', async () => {
      try {
        console.log('Running daily currency exchange rate update...');
        await updateCurrencyRates(pool);
      } catch (err) {
        console.error('Currency scheduler error:', err);
      }
    }, { timezone: 'Asia/Kolkata' });

    // Also run on startup to ensure rates are current
    console.log('Currency scheduler initialized (runs daily at 10:00 AM)');
  }
} catch (err) {
  console.warn('Currency scheduler setup skipped', err.message || err);
}

const getDailySummaryEmailRecipients = (recipients = [], adminEmails = []) => {
  const resolved = normalizeRecipients(Array.isArray(recipients) ? recipients : []).flatMap((recipient) => {
    if (recipient === '{{admin_email}}' || recipient === '{{admins}}') return adminEmails;
    return [recipient];
  });

  const toRecipients = [...new Set(resolved.filter((value) => !String(value).startsWith('bcc:')).filter(Boolean))];
  const bccRecipients = [...new Set(resolved.filter((value) => String(value).startsWith('bcc:')).map((value) => value.replace(/^bcc:/, '')).filter(Boolean))];
  return { toRecipients, bccRecipients };
};

const buildDailyWebsiteSummary = async ({ poolRef = pool } = {}) => {
  const [usersRes, contributorsRes, customersRes, adminsRes, pendingUsersRes, blockedUsersRes, activeContributorsRes, inactiveContributorsRes, pendingContributorsRes, blockedContributorsRes, deletedContributorsRes, activeCustomersRes, inactiveCustomersRes, pendingCustomersRes, blockedCustomersRes, deletedCustomersRes, totalAssetsRes, liveAssetsRes, pendingAssetsRes, rejectedAssetsRes, deletedAssetsRes, ordersRes, revenueRes, downloadsRes, newTodayRes, pricingRes] = await Promise.all([
    poolRef.query("SELECT COUNT(*)::int AS total_users FROM users"),
    poolRef.query("SELECT COUNT(*)::int AS total_contributors FROM users WHERE role = 'contributor'"),
    poolRef.query("SELECT COUNT(*)::int AS total_customers FROM users WHERE role = 'customer'"),
    poolRef.query("SELECT COUNT(*)::int AS total_admins FROM users WHERE role = 'admin'"),
    poolRef.query("SELECT COUNT(*)::int AS pending_users FROM users WHERE status ILIKE 'pending'"),
    poolRef.query("SELECT COUNT(*)::int AS blocked_users FROM users WHERE status ILIKE 'blocked'"),
    poolRef.query("SELECT COUNT(*)::int AS active_contributors FROM users WHERE role ILIKE 'contributor' AND status ILIKE 'active'"),
    poolRef.query("SELECT COUNT(*)::int AS inactive_contributors FROM users WHERE role ILIKE 'contributor' AND status ILIKE 'inactive'"),
    poolRef.query("SELECT COUNT(*)::int AS pending_contributors FROM users WHERE role ILIKE 'contributor' AND status ILIKE 'pending'"),
    poolRef.query("SELECT COUNT(*)::int AS blocked_contributors FROM users WHERE role ILIKE 'contributor' AND status ILIKE 'blocked'"),
    poolRef.query("SELECT COUNT(*)::int AS deleted_contributors FROM activity_events WHERE event_type = 'ACCOUNT_STATUS_CHANGED' AND user_role ILIKE 'contributor' AND created_at >= NOW() - INTERVAL '30 days' AND (metadata->>'new_status' ILIKE 'deleted' OR metadata->>'action' ILIKE 'delete')"),
    poolRef.query("SELECT COUNT(*)::int AS active_customers FROM users WHERE role ILIKE 'customer' AND status ILIKE 'active'"),
    poolRef.query("SELECT COUNT(*)::int AS inactive_customers FROM users WHERE role ILIKE 'customer' AND status ILIKE 'inactive'"),
    poolRef.query("SELECT COUNT(*)::int AS pending_customers FROM users WHERE role ILIKE 'customer' AND status ILIKE 'pending'"),
    poolRef.query("SELECT COUNT(*)::int AS blocked_customers FROM users WHERE role ILIKE 'customer' AND status ILIKE 'blocked'"),
    poolRef.query("SELECT COUNT(*)::int AS deleted_customers FROM activity_events WHERE event_type = 'ACCOUNT_STATUS_CHANGED' AND user_role ILIKE 'customer' AND created_at >= NOW() - INTERVAL '30 days' AND (metadata->>'new_status' ILIKE 'deleted' OR metadata->>'action' ILIKE 'delete')"),
    poolRef.query("SELECT COUNT(*)::int AS total_assets FROM images"),
    poolRef.query("SELECT COUNT(*)::int AS live_assets FROM images WHERE status ILIKE 'approved' OR status ILIKE 'published' OR status ILIKE 'live'"),
    poolRef.query("SELECT COUNT(*)::int AS pending_assets FROM images WHERE status ILIKE 'pending'"),
    poolRef.query("SELECT COUNT(*)::int AS rejected_assets FROM images WHERE status ILIKE 'rejected'"),
    poolRef.query("SELECT COUNT(*)::int AS deleted_assets_last_30_days FROM activity_events WHERE event_type = 'ASSET_DELETED' AND created_at >= NOW() - INTERVAL '30 days'"),
    poolRef.query("SELECT COUNT(*)::int AS total_orders FROM orders"),
    poolRef.query("SELECT COALESCE(SUM(CASE WHEN order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS total_revenue FROM orders"),
    poolRef.query("SELECT COALESCE(SUM(downloads_count), 0)::int AS total_downloads FROM orders"),
    poolRef.query("SELECT COUNT(*)::int AS new_today FROM users WHERE created_at::date = CURRENT_DATE"),
    poolRef.query("SELECT exchange_rate FROM pricing_settings ORDER BY id DESC LIMIT 1")
  ]);

  const totalRevenueUsd = Number(revenueRes.rows[0]?.total_revenue || 0);
  const exchangeRate = Number(pricingRes.rows[0]?.exchange_rate || 83);
  const totalRevenueInr = totalRevenueUsd * exchangeRate;

  return {
    siteName: process.env.APP_NAME || 'GFXunlimit',
    generatedAt: new Date(),
    totalUsers: Number(usersRes.rows[0]?.total_users || 0),
    totalContributors: Number(contributorsRes.rows[0]?.total_contributors || 0),
    totalCustomers: Number(customersRes.rows[0]?.total_customers || 0),
    totalAdmins: Number(adminsRes.rows[0]?.total_admins || 0),
    pendingUsers: Number(pendingUsersRes.rows[0]?.pending_users || 0),
    blockedUsers: Number(blockedUsersRes.rows[0]?.blocked_users || 0),
    activeContributors: Number(activeContributorsRes.rows[0]?.active_contributors || 0),
    inactiveContributors: Number(inactiveContributorsRes.rows[0]?.inactive_contributors || 0),
    pendingContributors: Number(pendingContributorsRes.rows[0]?.pending_contributors || 0),
    blockedContributors: Number(blockedContributorsRes.rows[0]?.blocked_contributors || 0),
    deletedContributorsLast30Days: Number(deletedContributorsRes.rows[0]?.deleted_contributors || 0),
    activeCustomers: Number(activeCustomersRes.rows[0]?.active_customers || 0),
    inactiveCustomers: Number(inactiveCustomersRes.rows[0]?.inactive_customers || 0),
    pendingCustomers: Number(pendingCustomersRes.rows[0]?.pending_customers || 0),
    blockedCustomers: Number(blockedCustomersRes.rows[0]?.blocked_customers || 0),
    deletedCustomersLast30Days: Number(deletedCustomersRes.rows[0]?.deleted_customers || 0),
    totalAssets: Number(totalAssetsRes.rows[0]?.total_assets || 0),
    liveAssets: Number(liveAssetsRes.rows[0]?.live_assets || 0),
    pendingAssets: Number(pendingAssetsRes.rows[0]?.pending_assets || 0),
    rejectedAssets: Number(rejectedAssetsRes.rows[0]?.rejected_assets || 0),
    deletedAssetsLast30Days: Number(deletedAssetsRes.rows[0]?.deleted_assets_last_30_days || 0),
    totalOrders: Number(ordersRes.rows[0]?.total_orders || 0),
    totalRevenueUsd,
    totalRevenueInr,
    exchangeRate,
    totalDownloads: Number(downloadsRes.rows[0]?.total_downloads || 0),
    newToday: Number(newTodayRes.rows[0]?.new_today || 0),
  };
};

const formatCurrency = (value) => {
  const n = Number(value || 0);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);
};

const renderDailyWebsiteSummaryHtml = (summary) => {
  const dateText = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'full',
    timeStyle: 'short'
  }).format(summary.generatedAt);

  const metricsData = [
    ['Users', summary.totalUsers],
    ['Customers', summary.totalCustomers],
    ['Contributors', summary.totalContributors],
    ['Live Assets', summary.liveAssets],
    ['Pending Assets', summary.pendingAssets],
    ['Rejected Assets', summary.rejectedAssets],
    ['Deleted Assets (Last 30 Days)', summary.deletedAssetsLast30Days],
    ['Orders', summary.totalOrders],
    ['Revenue (USD)', formatCurrency(summary.totalRevenueUsd)],
    ['Revenue (INR)', new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(summary.totalRevenueInr)],
    ['Downloads', summary.totalDownloads],
    ['New Today', summary.newToday]
  ];

  return `
    <div style="font-family: Arial, sans-serif; color: #111827; background: #f8fafc; padding: 24px;">
      <div style="max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: linear-gradient(135deg, #1d4ed8, #2563eb); color: #fff; padding: 20px 24px;">
          <div style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.82;">Website Summary</div>
          <h2 style="margin: 8px 0 0; font-size: 28px;">${summary.siteName}</h2>
          <div style="margin-top: 8px; font-size: 13px; opacity: 0.88;">Generated: ${dateText}</div>
        </div>
        <div style="padding: 24px;">
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 2px solid #1d4ed8;">
                <th style="padding: 12px; text-align: left; font-weight: 700; color: #1d4ed8; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em;">Metric</th>
                <th style="padding: 12px; text-align: right; font-weight: 700; color: #1d4ed8; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em;">Value</th>
              </tr>
            </thead>
            <tbody>
              ${metricsData.map(([label, value], idx) => `
                <tr style="border-bottom: 1px solid #e2e8f0; background: ${idx % 2 === 0 ? '#ffffff' : '#f9fafb'};">
                  <td style="padding: 14px 12px; color: #334155; font-weight: 500;">${label}</td>
                  <td style="padding: 14px 12px; text-align: right; color: #0f172a; font-weight: 700; font-size: 15px;">${value}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div style="border-top: 1px solid #e2e8f0; padding-top: 18px; color: #334155; line-height: 1.6;">
            <div><strong>Daily status:</strong> ${summary.liveAssets} live assets, ${summary.pendingAssets} pending review, ${summary.rejectedAssets} rejected, ${summary.totalOrders} orders processed, and ${formatCurrency(summary.totalRevenueUsd)} USD (₹${summary.totalRevenueInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}) in completed revenue.</div>
            <div style="margin-top: 8px;"><strong>Engagement:</strong> ${summary.totalDownloads} total asset downloads recorded so far and ${summary.newToday} new users added today.</div>
          </div>
        </div>
      </div>
    </div>
  `;
};

const sendDailyWebsiteSummary = async ({ poolRef = pool, now = new Date() } = {}) => {
  const ruleRes = await poolRef.query("SELECT * FROM notification_rules WHERE event_key = 'daily_reports' AND enable_email IS NOT FALSE ORDER BY updated_at DESC LIMIT 1");
  const rule = ruleRes.rows[0];
  if (!rule) return false;

  const scheduleTime = (rule.schedule_time || (rule.metadata && rule.metadata.schedule_time) || '11:00').trim();
  const [hour, minute] = scheduleTime.split(':').map((part) => Number(part || 0));
  const [localHour, localMinute] = getZonedTimeKey(now, 'Asia/Kolkata').split(':').map(Number);
  const isDue = (localHour === hour && localMinute === minute) || (localHour === hour && localMinute === minute + 1);
  if (!isDue) return false;

  const metadata = (rule.metadata && typeof rule.metadata === 'object' && !Array.isArray(rule.metadata)) ? rule.metadata : {};
  const lastSentKey = metadata.last_sent_date || metadata.last_sent_at || null;
  const todayKey = getZonedDateKey(now, 'Asia/Kolkata');
  const lastSentTimestamp = metadata.last_sent_at && !metadata.last_sent_date
    ? new Date(lastSentKey)
    : null;
  const lastSentDateKey = lastSentKey && metadata.last_sent_at && !metadata.last_sent_date
    ? Number.isFinite(lastSentTimestamp.getTime())
      ? getZonedDateKey(lastSentTimestamp, 'Asia/Kolkata')
      : String(lastSentKey).slice(0, 10)
    : String(lastSentKey || '').slice(0, 10);
  if (lastSentDateKey === todayKey) {
    return false;
  }

  const adminEmailsRes = await poolRef.query("SELECT email FROM users WHERE role = 'admin' AND email IS NOT NULL AND TRIM(email) <> ''");
  const adminEmails = adminEmailsRes.rows.map((row) => row.email).filter(Boolean);
  const recipients = getDailySummaryEmailRecipients(rule.recipients || [], adminEmails);
  const toRecipients = recipients.toRecipients.filter(Boolean);
  if (!toRecipients.length) return false;

  const summary = await buildDailyWebsiteSummary({ poolRef });
  const settingsRes = await poolRef.query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1');
  const settings = settingsRes.rows[0] || {};
  const hasSmtp = Boolean(settings.smtp_host || settings.smtp_user || settings.sender_email);
  if (!hasSmtp) return false;

  const subjectDate = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Kolkata'
  }).format(now);
  const subject = `${summary.siteName} daily website summary - ${subjectDate} IST`;
  const html = renderDailyWebsiteSummaryHtml(summary);

  await sendMail(settings, {
    to: toRecipients.join(', '),
    bcc: recipients.bccRecipients.length ? recipients.bccRecipients.join(', ') : undefined,
    subject,
    html,
    text: `${summary.siteName} daily website summary. Users: ${summary.totalUsers}, assets: ${summary.totalAssets}, orders: ${summary.totalOrders}, revenue: ${formatCurrency(summary.totalRevenueUsd)} USD (₹${summary.totalRevenueInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}).`
  });

  const nextMetadata = {
    ...(metadata || {}),
    last_sent_date: todayKey,
    last_sent_at: now.toISOString(),
    schedule_time: scheduleTime,
  };

  await poolRef.query(
    'UPDATE notification_rules SET metadata = COALESCE(metadata, \'' + '{}' + '\'::jsonb) || $1::jsonb, updated_at = now() WHERE id = $2',
    [nextMetadata, rule.id]
  );

  return true;
};

const DEFAULT_BRANDING_CONFIG = {
  heroBadge: "✨ World's Next Creative Marketplace",
  heroHeadingLine1: "Discover Millions of",
  heroHeadingLine2: "Creative Stock Assets",
  heroParagraph: "Browse {totalImages}+ royalty-free photos, vectors, illustrations, PSD files, templates and creative assets from creators around the world.",
  topTab: "GFXunlimit"
};

const normalizeBrandingConfig = (config) => {
  const nextConfig = { ...DEFAULT_BRANDING_CONFIG, ...(config || {}) };
  const customerBannerFile = path.join(__dirname, "uploads", "branding", "customerBanner.png");
  if (!nextConfig.customerBanner && fs.existsSync(customerBannerFile)) {
    nextConfig.customerBanner = "/api/files/branding/customerBanner.png";
  }
  const contributorBannerFile = path.join(__dirname, "uploads", "branding", "contributorBanner.png");
  if (!nextConfig.contributorBanner && fs.existsSync(contributorBannerFile)) {
    nextConfig.contributorBanner = "/api/files/branding/contributorBanner.png";
  }
  [
    "logo",
    "favicon",
    "watermarkLogo",
    "watermarkFavicon",
    "heroBanner",
    "customerBanner",
    "contributorBanner",
    "profileIconCustomer",
    "profileIconContributor",
    "profileIconAdmin",
    ...BRANDING_PAGE_IMAGE_FIELDS,
  ].forEach((key) => {
    const value = nextConfig[key];
    if (typeof value === "string" && value.startsWith("/uploads/")) {
      nextConfig[key] = value.replace(/^\/uploads\//, "/api/files/");
    }
  });
  return nextConfig;
};

const getBrandingConfig = () => {
  const brandingFile = path.join(__dirname, "uploads", "branding", "branding.json");
  if (!fs.existsSync(brandingFile)) {
    return normalizeBrandingConfig({});
  }

  try {
    const persisted = JSON.parse(fs.readFileSync(brandingFile, "utf8")) || {};
    return normalizeBrandingConfig(persisted);
  } catch (err) {
    console.error("Failed to read branding config", err.message || err);
    return normalizeBrandingConfig({});
  }
};

const saveBrandingConfig = (nextConfig) => {
  const brandingDir = path.join(__dirname, "uploads", "branding");
  const brandingFile = path.join(brandingDir, "branding.json");
  fs.mkdirSync(brandingDir, { recursive: true });
  fs.writeFileSync(brandingFile, JSON.stringify(normalizeBrandingConfig(nextConfig), null, 2));
};

const getBrandingLogoStorageRoots = () => {
  const configuredRoots = assetStorageConnections.getConfiguredStorageRoots();
  const brandingConfig = getBrandingConfig();
  const currentLogo = brandingLogoStorage.getLogoDetails(brandingConfig.logo);
  const currentFavicon = brandingLogoStorage.getFaviconDetails(brandingConfig.favicon);
  return getAllowedStorageRoots({
    currentRoots: [
      ...configuredRoots.assetLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
      ...configuredRoots.thumbnailLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
      configuredRoots.assetsRoot || assetThumbnails.getOriginalAssetStorageRoot(),
      configuredRoots.thumbnailStoragePath,
      ...brandingLogoStorage.getKnownDirectories(),
      currentLogo?.sourceDirectory,
      currentFavicon?.sourceDirectory,
    ],
  });
};

const getPaymentSettings = () => {
  const paymentDir = path.join(__dirname, "uploads", "payments");
  const paymentFile = path.join(paymentDir, "settings.json");
  if (!fs.existsSync(paymentFile)) {
    return { enabledGateways: [] };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(paymentFile, "utf8")) || {};
    const normalized = parsed && typeof parsed === 'object' ? parsed : {};
    const enabledGateways = Array.isArray(normalized.enabledGateways)
      ? normalized.enabledGateways
      : Object.values(normalized)
          .filter((value) => value && typeof value === 'object' && value.gateway)
          .map((value) => String(value.gateway).trim())
          .filter(Boolean);

    return {
      ...normalized,
      enabledGateways: [...new Set(enabledGateways.map((gateway) => String(gateway).trim()).filter(Boolean))],
    };
  } catch (err) {
    console.error("Failed to read payment settings", err.message || err);
    return { enabledGateways: [] };
  }
};

const savePaymentSettings = (nextConfig) => {
  const paymentDir = path.join(__dirname, "uploads", "payments");
  const paymentFile = path.join(paymentDir, "settings.json");
  fs.mkdirSync(paymentDir, { recursive: true });

  const normalized = nextConfig && typeof nextConfig === 'object' ? nextConfig : {};
  const enabledGateways = Array.isArray(normalized.enabledGateways)
    ? normalized.enabledGateways
    : Object.values(normalized)
        .filter((value) => value && typeof value === 'object' && value.gateway)
        .map((value) => String(value.gateway).trim())
        .filter(Boolean);

  const sanitized = {
    ...normalized,
    enabledGateways: [...new Set(enabledGateways.map((gateway) => String(gateway).trim()).filter(Boolean))],
  };

  fs.writeFileSync(paymentFile, JSON.stringify(sanitized, null, 2));
  return sanitized;
};

const TRANSACTION_SEQUENCE_LIMIT = 9999999999n;

const formatTransactionId = (sequence) => {
  const zeroBasedSequence = sequence - 1n;
  const cycle = zeroBasedSequence / TRANSACTION_SEQUENCE_LIMIT;
  const number = (zeroBasedSequence % TRANSACTION_SEQUENCE_LIMIT) + 1n;
  const cycleNumber = cycle / 26n;
  const cycleLetter = String.fromCharCode(Number(cycle % 26n) + 65);
  return `GFX${cycleNumber}${cycleLetter}${String(number).padStart(10, '0')}`;
};

const getNextTransactionId = async (db = pool) => {
  await db.query('SELECT pg_advisory_xact_lock($1)', [781246]);
  const result = await db.query(`
    SELECT transaction_id
    FROM payments
    WHERE transaction_id ~ '^GFX(SUB)?[0-9]+[A-Z][0-9]{10}$'
    ORDER BY id DESC
    LIMIT 1
  `);
  const match = String(result.rows[0]?.transaction_id || '').match(/^GFX(?:SUB)?(\d+)([A-Z])(\d{10})$/);
  if (!match) return formatTransactionId(1n);

  const currentSequence = (
    (BigInt(match[1]) * 26n + BigInt(match[2].charCodeAt(0) - 65)) * TRANSACTION_SEQUENCE_LIMIT
  ) + BigInt(match[3]);
  return formatTransactionId(currentSequence + 1n);
};

const getSubscriptionOrderNumber = async (db = pool) => {
  const parts = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: '2-digit' }).formatToParts(new Date());
  const day = parts.find((part) => part.type === 'day')?.value || '00';
  const month = parts.find((part) => part.type === 'month')?.value || '00';
  const year = parts.find((part) => part.type === 'year')?.value || '00';
  const datePrefix = `${day}${month}${year}`;
  const result = await db.query(`SELECT order_number FROM orders WHERE order_number LIKE $1 OR order_number LIKE $2`, [`GFX${datePrefix}-%`, `GFXSUB${datePrefix}-%`]);
  const maxSequence = result.rows.reduce((max, row) => {
    const sequence = Number.parseInt(String(row.order_number || '').split('-').pop(), 10);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `GFXSUB${datePrefix}-${String(maxSequence + 1).padStart(2, '0')}`;
};

const getSubscriptionInvoiceNumber = async (db = pool) => {
  const now = new Date();
  const { year, month, day } = getZonedDateTimeParts(now, 'Asia/Kolkata');
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const yy = String(year).slice(-2);
  const dayAbbr = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(now).toUpperCase();
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const monthCode = [((month - 3 + 12) % 12), ((month - 2 + 12) % 12), month - 1].map((index) => monthNames[index][0]).join('');
  const prefix = `GFXSUB${dd}${mm}${yy}${dayAbbr}${monthCode}`;
  const existingResult = await db.query(
    `SELECT invoice_number FROM invoices WHERE invoice_number LIKE $1
     UNION ALL
     SELECT invoice_number FROM orders WHERE invoice_number LIKE $1`,
    [`${prefix}%`]
  );
  const maxSequence = existingResult.rows.reduce((max, row) => {
    const sequence = Number.parseInt(String(row.invoice_number || '').slice(prefix.length), 10);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(maxSequence + 1).padStart(2, '0')}`;
};

const DEFAULT_OTP_SETTINGS = {
  default_recipient: "",
  bcc_recipients: "",
  login_subject: "Login OTP",
  registration_subject: "Account Verification OTP",
  recovery_subject: "Password Recovery OTP",
  login_body: "Hello {{full_name}},<br>Your login OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
  registration_body: "Hello {{full_name}},<br>Your account verification OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
  recovery_body: "Hello {{full_name}},<br>Your password recovery OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.",
  valid_minutes: 10,
};

const getOtpSettings = () => {
  const otpSettingsDir = path.join(__dirname, "uploads");
  const otpSettingsFile = path.join(otpSettingsDir, "otp-settings.json");
  fs.mkdirSync(otpSettingsDir, { recursive: true });

  if (!fs.existsSync(otpSettingsFile)) {
    return { ...DEFAULT_OTP_SETTINGS };
  }

  try {
    const persisted = JSON.parse(fs.readFileSync(otpSettingsFile, "utf8")) || {};
    return {
      ...DEFAULT_OTP_SETTINGS,
      ...persisted,
      valid_minutes: Number(persisted?.valid_minutes ?? DEFAULT_OTP_SETTINGS.valid_minutes) || DEFAULT_OTP_SETTINGS.valid_minutes,
    };
  } catch (err) {
    console.error("Failed to read OTP settings", err.message || err);
    return { ...DEFAULT_OTP_SETTINGS };
  }
};

const saveOtpSettings = (nextConfig = {}) => {
  const otpSettingsDir = path.join(__dirname, "uploads");
  const otpSettingsFile = path.join(otpSettingsDir, "otp-settings.json");
  fs.mkdirSync(otpSettingsDir, { recursive: true });

  const normalizedSettings = {
    ...DEFAULT_OTP_SETTINGS,
    ...nextConfig,
    valid_minutes: Number(nextConfig?.valid_minutes ?? DEFAULT_OTP_SETTINGS.valid_minutes) || DEFAULT_OTP_SETTINGS.valid_minutes,
  };

  fs.writeFileSync(otpSettingsFile, JSON.stringify(normalizedSettings, null, 2));
  return normalizedSettings;
};

const escapeEmailHtml = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const getConfiguredAdminEmail = async () => {
  const result = await pool.query("SELECT email FROM admin_email_settings WHERE id = 1");
  return String(result.rows[0]?.email || "").trim();
};

const hashCustomSubscriptionOtp = (value) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

const sendCustomSubscriptionOtpEmail = async (email, otpCode, fullName = "User") => {
  const otpSettings = getOtpSettings();
  const settingsRes = await pool.query("SELECT * FROM email_settings ORDER BY id DESC LIMIT 1");
  const settings = settingsRes.rows[0] || {};
  const validMinutes = Number(otpSettings.valid_minutes || 10);
  const subject = String(otpSettings.registration_subject || "Account Verification OTP")
    .replace(/{{full_name}}/g, fullName);
  const html = String(otpSettings.registration_body || "Hello {{full_name}},<br>Your account verification OTP is <strong>{{otp}}</strong>.<br>This code is valid for {{valid_minutes}} minutes.")
    .replace(/{{full_name}}/g, fullName)
    .replace(/{{otp}}/g, otpCode)
    .replace(/{{valid_minutes}}/g, String(validMinutes));
  const mailOptions = {
    to: email,
    subject,
    html,
    text: `Hello ${fullName},\nYour account verification OTP is ${otpCode}. This code is valid for ${validMinutes} minutes.`,
  };
  if (otpSettings.bcc_recipients && otpSettings.bcc_recipients.trim()) {
    mailOptions.bcc = otpSettings.bcc_recipients;
  }
  await sendMail(settings, {
    ...mailOptions,
  });
};

const shouldUseOtpDebugFallback = () => {
  const value = String(process.env.OTP_EMAIL_DEBUG || process.env.OTP_DEBUG || "").trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(value)) {
    return true;
  }
  return process.env.NODE_ENV !== "production";
};

const sendLoginOtpEmail = async (userRow) => {
  try {
    const otpSettings = getOtpSettings();
    const settingsRes = await pool.query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {};
    const validMinutes = Number(otpSettings.valid_minutes || 10);
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + validMinutes * 60 * 1000);

    await pool.query(
      `UPDATE users
       SET otp_code = $1,
           otp_context = 'login',
           otp_code_expires_at = $2
       WHERE id = $3`,
      [otpCode, expiresAt, userRow.id]
    );

    const fullName = userRow.full_name || userRow.username || 'User';
    const subject = (otpSettings.login_subject || 'Login OTP').replace(/{{full_name}}/g, fullName);
    const htmlBody = String(otpSettings.login_body || 'Your login OTP is <strong>{{otp}}</strong>.').
      replace(/{{full_name}}/g, fullName).
      replace(/{{otp}}/g, otpCode).
      replace(/{{valid_minutes}}/g, String(validMinutes));
    const textBody = `Hello ${fullName},\nYour login OTP is ${otpCode}. This code is valid for ${validMinutes} minutes.`;

    if (!settings.smtp_host || !settings.smtp_user || !settings.sender_email) {
      const debugFallback = shouldUseOtpDebugFallback();
      if (debugFallback) {
        console.warn(`OTP debug fallback enabled for login. OTP code for ${userRow.email}: ${otpCode}`);
        return { otpCode, expiresAt, sent: true, debugOnly: true };
      }
      return { otpCode, expiresAt, sent: false };
    }

    try {
      await sendMail(settings, {
        to: userRow.email,
        bcc: otpSettings.bcc_recipients || undefined,
        subject,
        html: htmlBody,
        text: textBody,
      });
      return { otpCode, expiresAt, sent: true, debugOnly: false };
    } catch (mailErr) {
      if (shouldUseOtpDebugFallback()) {
        console.warn(`OTP debug fallback enabled after login email failure for ${userRow.email}. Code: ${otpCode}`, {
          error: mailErr.message || mailErr,
        });
        return { otpCode, expiresAt, sent: true, debugOnly: true };
      }
      throw mailErr;
    }
  } catch (err) {
    console.error('Failed to send login OTP email', err.message || err);
    return { sent: false };
  }
};

const sendAdminSecurityLoginOtpEmail = async (userRow) => {
  let otpCode = "";
  try {
    const adminEmail = await getConfiguredAdminEmail();
    if (!adminEmail) {
      return { sent: false, error: "Set an admin security email before using this login flow." };
    }

    const otpSettings = getOtpSettings();
    const settingsRes = await pool.query("SELECT * FROM email_settings ORDER BY id DESC LIMIT 1");
    const settings = settingsRes.rows[0] || {};
    const validMinutes = Number(otpSettings.valid_minutes || 10);
    const hasSmtpConfig = Boolean(settings.smtp_host && settings.smtp_user && settings.sender_email);
    if (!hasSmtpConfig && !shouldUseOtpDebugFallback()) {
      return { sent: false, error: "Email delivery is not configured." };
    }

    otpCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + validMinutes * 60 * 1000);
    await pool.query(
      `UPDATE users
       SET otp_code = $1,
           otp_context = 'admin_security_login',
           otp_code_expires_at = $2
       WHERE id = $3`,
      [otpCode, expiresAt, userRow.id]
    );

    if (!hasSmtpConfig) {
      console.warn(`OTP debug fallback enabled for admin security login. OTP code for ${adminEmail}: ${otpCode}`);
      return { sent: true, expiresAt, debugOnly: true };
    }

    const fullName = userRow.full_name || userRow.username || "Admin";
    const safeFullName = escapeEmailHtml(fullName);
    await sendMail(settings, {
      to: adminEmail,
      subject: "Admin login verification code",
      text: `Hello ${fullName}, your admin login verification code is ${otpCode}. It expires in ${validMinutes} minutes.`,
      html: `<p>Hello ${safeFullName},</p><p>Your admin login verification code is:</p><p style="font-size:24px;font-weight:700;letter-spacing:6px">${otpCode}</p><p>This code expires in ${validMinutes} minutes.</p>`,
    });
    return { sent: true, expiresAt, debugOnly: false };
  } catch (error) {
    if (otpCode) {
      try {
        await pool.query(
          `UPDATE users
           SET otp_code = NULL, otp_context = NULL, otp_code_expires_at = NULL
           WHERE id = $1 AND otp_code = $2 AND otp_context = 'admin_security_login'`,
          [userRow.id, otpCode]
        );
      } catch (clearError) {
        console.error("Could not clear undelivered admin login OTP:", clearError.message || clearError);
      }
    }
    console.error("Failed to send admin security login OTP:", error.message || error);
    return { sent: false, error: "Unable to send the admin login verification code." };
  }
};

const sendRegistrationOtpEmail = async (userRow) => {
  try {
    const otpSettings = getOtpSettings();
    const settingsRes = await pool.query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {};
    const validMinutes = Number(otpSettings.valid_minutes || 10);
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + validMinutes * 60 * 1000);

    await pool.query(
      `UPDATE users
       SET otp_code = $1,
           otp_context = 'registration',
           otp_code_expires_at = $2
       WHERE id = $3`,
      [otpCode, expiresAt, userRow.id]
    );

    const fullName = userRow.full_name || userRow.username || 'User';
    const subject = (otpSettings.registration_subject || 'Account Verification OTP').replace(/{{full_name}}/g, fullName);
    const htmlBody = String(otpSettings.registration_body || 'Your account verification OTP is <strong>{{otp}}</strong>.').
      replace(/{{full_name}}/g, fullName).
      replace(/{{otp}}/g, otpCode).
      replace(/{{valid_minutes}}/g, String(validMinutes));
    const textBody = `Hello ${fullName},\nYour account verification OTP is ${otpCode}. This code is valid for ${validMinutes} minutes.`;

    if (!settings.smtp_host || !settings.smtp_user || !settings.sender_email) {
      const debugFallback = shouldUseOtpDebugFallback();
      if (debugFallback) {
        console.warn(`OTP debug fallback enabled for registration. OTP code for ${userRow.email}: ${otpCode}`);
        return { otpCode, expiresAt, sent: true, debugOnly: true };
      }
      console.warn('Email settings incomplete - cannot send OTP');
      return { otpCode, expiresAt, sent: false };
    }

    const mailOptions = {
      to: userRow.email,
      subject,
      html: htmlBody,
      text: textBody,
    };

    // Only add BCC if recipients are configured
    if (otpSettings.bcc_recipients && otpSettings.bcc_recipients.trim()) {
      mailOptions.bcc = otpSettings.bcc_recipients;
    }

    console.log(`Sending registration OTP email to ${userRow.email}`);
    try {
      const result = await sendMail(settings, mailOptions);
      console.log(`✅ Registration OTP email sent successfully to ${userRow.email}`, {
        messageId: result.messageId,
        response: result.response,
      });
      return { otpCode, expiresAt, sent: true, debugOnly: false };
    } catch (mailErr) {
      if (shouldUseOtpDebugFallback()) {
        console.warn(`OTP debug fallback enabled after registration email failure for ${userRow.email}. Code: ${otpCode}`, {
          error: mailErr.message || mailErr,
          code: mailErr.code,
          command: mailErr.command,
        });
        return { otpCode, expiresAt, sent: true, debugOnly: true };
      }
      console.error(`❌ Failed to send registration OTP email to ${userRow.email}:`, {
        error: mailErr.message || mailErr,
        code: mailErr.code,
        command: mailErr.command,
      });
      throw mailErr;
    }
  } catch (err) {
    console.error('Failed to send registration OTP email:', err.message || err);
    return { sent: false };
  }
};

const sendRecoveryOtpEmail = async (userRow) => {
  try {
    const otpSettings = getOtpSettings();
    const isAdminAccount = String(userRow.role || "").trim().toLowerCase() === "admin";
    const adminEmail = isAdminAccount ? await getConfiguredAdminEmail() : "";
    if (isAdminAccount && !adminEmail) {
      return { sent: false, error: "Set an admin security email before using password recovery." };
    }
    const settingsRes = await pool.query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {};
    if (!settings.smtp_host && !settings.smtp_user && !settings.sender_email) {
      console.warn('Email settings incomplete - cannot send recovery OTP');
      return { sent: false, error: "Email delivery is not configured. Please contact an administrator." };
    }

    const validMinutes = Number(otpSettings.valid_minutes || 10);
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + validMinutes * 60 * 1000);

    await pool.query(
      `UPDATE users
       SET otp_code = $1,
           otp_context = 'recovery',
           otp_code_expires_at = $2
       WHERE id = $3`,
      [otpCode, expiresAt, userRow.id]
    );

    const fullName = userRow.full_name || userRow.username || 'User';
    const subject = (otpSettings.recovery_subject || 'Password Recovery OTP').replace(/{{full_name}}/g, fullName);
    const htmlBody = String(otpSettings.recovery_body || 'Your password recovery OTP is <strong>{{otp}}</strong>.').
      replace(/{{full_name}}/g, fullName).
      replace(/{{otp}}/g, otpCode).
      replace(/{{valid_minutes}}/g, String(validMinutes));
    const textBody = `Hello ${fullName},\nYour password recovery OTP is ${otpCode}. This code is valid for ${validMinutes} minutes.`;

    const recipients = buildRecoveryEmailRecipientList({
      registeredEmail: userRow.email,
      configuredAdminEmail: adminEmail,
      configuredBccRecipients: otpSettings.bcc_recipients,
    });
    const deliveryResults = await sendRecoveryEmailToRecipients(recipients, async (recipient) => {
      await sendMail(settings, {
        to: recipient,
        subject,
        html: htmlBody,
        text: textBody,
      });
    });
    deliveryResults.forEach(({ sent, error }) => {
      if (!sent) {
        console.error('Recovery OTP recipient delivery failed', {
          code: error?.code || null,
          responseCode: error?.responseCode || null,
          command: error?.command || null,
        });
      }
    });

    const requiredRecipient = isAdminAccount ? adminEmail : userRow.email;
    if (!hasRecoveryDeliveryToRecipient(deliveryResults, requiredRecipient)) {
      await pool.query(
        `UPDATE users
         SET otp_code = NULL,
             otp_context = NULL,
             otp_code_expires_at = NULL
         WHERE id = $1 AND otp_code = $2 AND otp_context = 'recovery'`,
        [userRow.id, otpCode]
      );
      return {
        sent: false,
        error: isAdminAccount
          ? "We couldn't send the recovery OTP to the configured admin security email. Check that address and try again."
          : "We couldn't send the recovery OTP to the registered email. Check that address and try again.",
      };
    }

    return {
      otpCode,
      expiresAt,
      sent: true,
      additionalAdminRecipient: Boolean(adminEmail),
      registeredEmailSent: hasRecoveryDeliveryToRecipient(deliveryResults, userRow.email),
      partialDelivery: deliveryResults.some(({ sent }) => !sent),
    };
  } catch (err) {
    console.error('Failed to send recovery OTP email:', {
      code: err?.code || null,
      responseCode: err?.responseCode || null,
      command: err?.command || null,
      message: err?.message || String(err),
    });
    return { sent: false, error: "Failed to send recovery OTP email. Please try again later." };
  }
};

const getRecoveryOtpDeliveryMessage = (result, resent = false) => {
  const action = resent ? "resent" : "sent";
  if (result.additionalAdminRecipient && result.partialDelivery && !result.registeredEmailSent) {
    return `The recovery OTP was ${action} to the configured admin security email, but could not be sent to the registered email.`;
  }
  if (result.partialDelivery) {
    return `The recovery OTP was ${action}, but one or more additional recipient addresses could not receive it.`;
  }
  if (result.additionalAdminRecipient) {
    return `The same recovery OTP was ${action} to the registered email and the configured admin security email.`;
  }
  return resent
    ? "Recovery OTP resent to your registered email."
    : "Recovery OTP sent to your registered email. Please verify it to continue.";
};

const saveRecoveredPassword = async (userRow, passwordHash) => {
  if (String(userRow.role || "").trim().toLowerCase() === "admin") {
    await adminLoginSecurity.resetAdminPasswordAndSecurity(pool, userRow.id, passwordHash);
    return true;
  }
  await pool.query(
    `UPDATE users
     SET password = $1,
         otp_code = NULL,
         otp_context = NULL,
         otp_code_expires_at = NULL,
         temp_password = NULL,
         temp_password_expires_at = NULL
     WHERE id = $2`,
    [passwordHash, userRow.id]
  );
  return false;
};

const getClientIp = (req) => {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.headers['x-real-ip'] || req.socket?.remoteAddress || req.ip || 'unknown').trim();
};

const normalizeLocationPart = (value) => String(value || "").trim();

const isCompleteLocation = (location) => (
  normalizeLocationPart(location?.country)
  && normalizeLocationPart(location?.state)
  && normalizeLocationPart(location?.city)
);

const resolveOrderLocation = async ({ browserLocation, billing, req }) => {
  if (
    Number.isFinite(Number(browserLocation?.latitude))
    && Number.isFinite(Number(browserLocation?.longitude))
  ) {
    const browserResolved = await getReverseGeolocation(
      browserLocation.latitude,
      browserLocation.longitude
    );
    if (isCompleteLocation(browserResolved)) return browserResolved;
  }

  const ipResolved = await getStructuredIpGeolocation(getClientIp(req));
  if (isCompleteLocation(ipResolved)) return ipResolved;

  const manualLocation = {
    country: normalizeLocationPart(billing?.country || billing?.countryName),
    state: normalizeLocationPart(billing?.state || billing?.province),
    city: normalizeLocationPart(billing?.city),
    source: "manual",
  };
  if (isCompleteLocation(manualLocation)) return manualLocation;

  return null;
};

const resolveActualDownloadLocation = async (req) => resolveDownloadLocation({
  browserLocation: {
    latitude: req.headers["x-browser-latitude"],
    longitude: req.headers["x-browser-longitude"],
  },
  ipAddress: getClientIp(req),
});

const sendAdminLoginFailureAlert = async ({ userRow, locationAudit, browserLocation }) => {
  const adminEmail = await getConfiguredAdminEmail();
  if (!adminEmail) throw new Error("The configured admin security email is not set.");
  const settingsResult = await pool.query("SELECT * FROM email_settings ORDER BY id DESC LIMIT 1");
  const settings = settingsResult.rows[0] || {};
  if (!settings.smtp_host || !settings.smtp_user || !settings.sender_email) {
    throw new Error("Email delivery is not configured.");
  }

  const safeBrowserLocation = loginSecurity.isValidBrowserLocation(browserLocation)
    ? browserLocation
    : null;
  const browserCoordinates = safeBrowserLocation
    ? `${safeBrowserLocation.latitude}, ${safeBrowserLocation.longitude} (accuracy ${safeBrowserLocation.accuracy}m)`
    : "Unavailable / not shared";
  const browserMapUrl = safeBrowserLocation
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${safeBrowserLocation.latitude},${safeBrowserLocation.longitude}`)}`
    : null;
  const eventTime = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "long",
  });
  const ipAddress = locationAudit.ipAddress || "Unknown";
  const ipLocation = locationAudit.geoLocation || "Unknown location";
  const details = [
    `Admin account: ${userRow.username}`,
    "Result: invalid password",
    `Time: ${eventTime} IST`,
    `IP address: ${ipAddress}`,
    `Approximate IP location: ${ipLocation}`,
    `IP location map: ${locationAudit.mapUrl || "Unavailable"}`,
    `Browser location: ${browserCoordinates}`,
    `Browser location map: ${browserMapUrl || "Unavailable"}`,
  ];
  await sendMail(settings, {
    to: adminEmail,
    subject: "Invalid admin login attempt",
    text: `An invalid password was entered for an admin account.\n\n${details.join("\n")}`,
  });
};

const createFailedLoginNotification = async ({ username, identifier, reason, ipAddress }) => {
  let auditLocation = {
    ipAddress: ipAddress || null,
    geoLocation: "Unknown location",
    mapUrl: null,
  };
  try {
    const {
      ipAddress: resolvedIpAddress,
      location: geoLocation,
      mapUrl,
    } = await getIpGeolocation(ipAddress);
    const eventIpAddress = resolvedIpAddress || ipAddress;
    auditLocation = { ipAddress: eventIpAddress || null, geoLocation, mapUrl };
    const admins = await pool.query("SELECT id, username FROM users WHERE role = 'admin' AND username IS NOT NULL");
    const attemptedUser = username || String(identifier || 'unknown').trim() || 'unknown';
    const source = eventIpAddress ? ` from ${eventIpAddress}` : '';
    const message = `Failed login attempt for ${attemptedUser}: ${reason}${source}, geo location: ${geoLocation}.`;
    const mapMessage = mapUrl ? ` Approximate Google Maps location: ${mapUrl}` : '';
    const notificationMessage = `${message}${mapMessage}`;
    const attemptedUserRecord = username
      ? (await pool.query(
        "SELECT id, username, role FROM users WHERE LOWER(username) = LOWER($1) AND username IS NOT NULL LIMIT 1",
        [username]
      )).rows[0]
      : null;
    await pool.query(
      `INSERT INTO activity_events (event_type, user_id, ip_address, description, metadata, success)
       VALUES ('USER_LOGIN_FAILED', $1, $2, $3, $4, FALSE)`,
      [null, eventIpAddress || null, message, JSON.stringify({ identifier: String(identifier || '').trim(), username: username || null, reason, geoLocation, mapUrl, reportedIpAddress: ipAddress || null })]
    );
    for (const admin of admins.rows) {
      await pool.query(
        'INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)',
        [admin.username, notificationMessage]
      );
      await createDirectMessage(pool, {
        senderId: null,
        recipientId: admin.id,
        subject: 'Failed login',
        body: notificationMessage,
        messageType: 'SYSTEM_NOTIFICATION',
        priority: 'HIGH'
      });
    }
    if (attemptedUserRecord && ['customer', 'contributor'].includes(String(attemptedUserRecord.role).toLowerCase())) {
      const userMessage = getUserFacingFailedLoginMessage(reason);
      await pool.query(
        'INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)',
        [attemptedUserRecord.username, userMessage]
      );
      await createDirectMessage(pool, {
        senderId: null,
        recipientId: attemptedUserRecord.id,
        subject: 'Failed login',
        body: userMessage,
        messageType: 'SYSTEM_NOTIFICATION',
        priority: 'NORMAL'
      });
    }
    const suspiciousResult = await pool.query(
      `SELECT COUNT(*)::int AS attempts
       FROM activity_events
       WHERE event_type = 'USER_LOGIN_FAILED'
         AND created_at >= NOW() - INTERVAL '15 minutes'
         AND (($1 <> '' AND ip_address::text = $1) OR $2 <> '' AND metadata->>'identifier' = $2)`,
      [String(eventIpAddress || ''), String(identifier || '').trim()]
    );
    if (Number(suspiciousResult.rows[0]?.attempts || 0) === 3) {
      const suspiciousMessage = `Suspicious login activity detected for ${attemptedUser}: 3 failed attempts within 15 minutes${source}, geo location: ${geoLocation}.${mapMessage}`;
      for (const admin of admins.rows) {
        await pool.query(
          'INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)',
          [admin.username, suspiciousMessage]
        );
      }
    }
    return auditLocation;
  } catch (notificationError) {
    console.error('Failed to create failed-login notification:', notificationError.message || notificationError);
    return auditLocation;
  }
};

const createLoginSecurityAdminAlert = async ({ username, stage, attempts }) => {
  const admins = await pool.query(
    "SELECT username FROM users WHERE role = 'admin' AND username IS NOT NULL"
  );
  const summary = (attempts || []).map((attempt) => {
    const browserLocation = attempt.browser_latitude != null
      && attempt.browser_longitude != null
      && Number.isFinite(Number(attempt.browser_latitude))
      && Number.isFinite(Number(attempt.browser_longitude))
      ? `${attempt.browser_latitude}, ${attempt.browser_longitude}${attempt.browser_accuracy == null ? "" : ` (accuracy ${attempt.browser_accuracy}m)`}`
      : "Unavailable / not granted";
    const browserMapUrl = attempt.browser_latitude != null && attempt.browser_longitude != null
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${attempt.browser_latitude},${attempt.browser_longitude}`)}`
      : null;
    return `${new Date(attempt.attempted_at).toISOString()} | IP ${attempt.ip_address || "unknown"} | IP location ${attempt.ip_geo_location || "unknown"}${attempt.ip_geo_map_url ? ` (${attempt.ip_geo_map_url})` : ""} | Browser location ${browserLocation}${browserMapUrl ? ` (${browserMapUrl})` : ""}`;
  }).join("\n");
  const message = `Login security escalation for ${username}: ${stage}.\nFailed attempts:\n${summary || "No attempt details recorded."}`;
  for (const admin of admins.rows) {
    await pool.query(
      "INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)",
      [admin.username, message]
    );
  }
};

const triggerNotificationEvent = async (eventKey, userData, options = {}) => {
  try {
    const eventType = {
      sign_in: 'USER_LOGIN',
      sign_out: 'USER_LOGOUT',
      logout: 'USER_LOGOUT',
      download: 'ASSET_DOWNLOADED',
      favorite: 'ASSET_FAVORITED',
      new_customer: 'USER_REGISTERED',
      new_contributor: 'USER_REGISTERED'
    }[eventKey];
    if (eventType && userData?.id) {
      const adminSessionEvent = userData.role === 'admin' && (eventKey === 'sign_in' || eventKey === 'sign_out');
      if (adminSessionEvent && userData.username) {
        await pool.query(
          'INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)',
          [userData.username, eventKey === 'sign_in' ? 'Admin login detected.' : 'Admin logout detected.']
        );

      }
      await recordBusinessEvent(pool, eventType, {
        userId: userData.id,
        userRole: userData.role,
        email: userData.email,
        skipAssetNotification: eventType === 'ASSET_DOWNLOADED',
        notificationOnly: adminSessionEvent,
        ipAddress: options.ipAddress,
        assetId: options.assetId,
        orderId: options.orderId,
        description: options.description
      });
      return;
    }
    const normalizedEventKey = resolveNotificationEventKey(eventKey);
    const email = userData?.email || options?.email;
    if (!email) return;
    const ruleRes = await pool.query(
      "SELECT * FROM notification_rules WHERE event_key = $1 AND enable_email IS NOT FALSE",
      [normalizedEventKey]
    );
    const rule = ruleRes.rows[0];
    if (!rule) return;

    const settingsRes = await pool.query(
      "SELECT * FROM email_settings ORDER BY id DESC LIMIT 1"
    );
    const settings = settingsRes.rows[0] || {};
    const hasSmtp = Boolean(settings.smtp_host || settings.smtp_user || settings.sender_email);
    if (!hasSmtp) return;

    const adminEmailsRes = await pool.query(
      "SELECT email FROM users WHERE role = 'admin' AND email IS NOT NULL AND TRIM(email) <> ''"
    );
    const adminEmails = adminEmailsRes.rows.map((row) => row.email).filter(Boolean);

    console.log('NOTIFY_TRACE', { eventKey: normalizedEventKey, email, ruleRecipients: rule.recipients });

    const resolvedRecipients = normalizeRecipients(Array.isArray(rule.recipients) ? rule.recipients : [])
      .flatMap((recipient) => {
        if (recipient === '{{customer_email}}' || recipient === '{{contributor_email}}') {
          return [userData.email];
        }
        if (recipient === '{{user_name}}') {
          return [userData.full_name || userData.username || userData.email];
        }
        if (recipient === '{{first_name}}') {
          const firstName = String(userData.full_name || userData.username || userData.email || '').split(/\s+/)[0];
          return [firstName || userData.email];
        }
        if (recipient === '{{admin_email}}' || recipient === '{{admins}}') {
          return adminEmails;
        }
        return [recipient];
      });

    const toRecipients = [...new Set(resolvedRecipients.filter((recipient) => !String(recipient).startsWith('bcc:')).filter(Boolean))];
    const bccRecipients = [...new Set(resolvedRecipients.filter((recipient) => String(recipient).startsWith('bcc:')).map((recipient) => recipient.replace(/^bcc:/, '')).filter(Boolean))];
    const finalRecipients = [...toRecipients, ...bccRecipients];
    console.log('NOTIFY_TRACE_RECIPIENTS', { toRecipients, bccRecipients, finalRecipients });
    if (!finalRecipients.length) return;

    const eventLabelMap = {
      new_contributor: 'New Contributor Registered',
      new_customer: 'New Customer Registered',
      sign_in: 'User Signed In',
      sign_out: 'User Signed Out',
      logout: 'User Logged Out',
      download: 'Image Downloaded',
      favorite: 'Asset Liked / Favorited'
    };
    const eventLabel = eventLabelMap[normalizedEventKey] || normalizedEventKey.replace(/_/g, ' ');
    const displayName = userData?.full_name || userData?.username || email || 'User';
    const activityDetails = normalizedEventKey === 'sign_out' || normalizedEventKey === 'logout'
      ? 'User signed out of the platform.'
      : normalizedEventKey === 'sign_in'
      ? 'User signed in to the platform.'
      : normalizedEventKey === 'download'
      ? 'User downloaded an image from the platform.'
      : normalizedEventKey === 'favorite'
      ? 'A user liked or favorited an asset.'
      : 'A new account was created on the platform.';
    const timestamp = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZoneName: 'short'
    }).format(new Date()).replace('GMT+5:30', 'IST');
    const template = rule?.template_id ? (await pool.query('SELECT subject, body FROM email_templates WHERE id = $1', [rule.template_id])).rows[0] : null;
    const content = buildNotificationEmailContent({
      eventKey: normalizedEventKey,
      eventLabel,
      activityDetails,
      displayName,
      email,
      template,
      userData: userData || {},
      templateData: {
        asset_title: options?.assetTitle || userData?.assetTitle || 'your asset',
        download_link: options?.downloadLink || '#',
        site_name: 'GFXunlimit'
      }
    });
    const subject = `${content.subject} - ${timestamp}`;
    const html = content.html;

    try {
      const trackedHtml = require('./email/newsletterTracking').injectTrackingIntoHtml(html, 0, email, process.env.APP_URL || 'http://localhost:5000');
      await sendMail(settings, {
        to: toRecipients.join(', '),
        bcc: bccRecipients.length ? bccRecipients.join(', ') : undefined,
        subject,
        html: trackedHtml,
        text: `${eventLabel}\nName: ${displayName}\nEmail: ${email}`
      });
      await pool.query(
        'INSERT INTO email_logs(recipient, subject, body, status, sender_email, delivered_at, created_at) VALUES($1,$2,$3,$4,$5, now(), now())',
        [toRecipients.join(', '), subject, trackedHtml, 'delivered', getSenderEmail(settings)]
      );

      if (email) {
        await pool.query(
          `INSERT INTO newsletter_tracking(campaign_id, recipient, status, created_at)
           VALUES($1, $2, 'delivered', now())
           ON CONFLICT (campaign_id, recipient)
           DO UPDATE SET status = 'delivered', created_at = LEAST(newsletter_tracking.created_at, now())`,
          [0, email]
        );
      }
    } catch (sendErr) {
      await pool.query(
        'INSERT INTO email_logs(recipient, subject, body, status, error_message, sender_email, created_at) VALUES($1,$2,$3,$4,$5,$6, now())',
        [toRecipients.join(', '), subject, html, 'failed', sendErr.message || String(sendErr), getSenderEmail(settings)]
      );
      throw sendErr;
    }
  } catch (err) {
    console.error('Notification trigger failed', err);
  }
};

app.get("/branding", async (req, res) => {
  res.json(getBrandingConfig());
});

const getBrandingLogoStorageResponse = () => {
  const brandingConfig = getBrandingConfig();
  const allowedRoots = getBrandingLogoStorageRoots();
  return {
    directoryPath: brandingLogoStorage.getConfiguredDirectory(),
    defaultDirectoryPath: brandingLogoStorage.getDefaultDirectory(),
    logo: brandingLogoStorage.getLogoDetails(brandingConfig.logo),
    favicon: brandingLogoStorage.getFaviconDetails(brandingConfig.favicon),
    files: brandingLogoStorage.listBrandingFiles(brandingConfig, allowedRoots),
  };
};

app.get("/admin/branding/logo-storage", verifyAdmin, (_req, res) => {
  try {
    return res.json(getBrandingLogoStorageResponse());
  } catch (error) {
    console.error("Failed to load brand logo storage settings", error);
    return res.status(500).json({ error: "Unable to load brand logo storage settings." });
  }
});

app.put("/admin/branding/logo-storage", verifyAdmin, (req, res) => {
  try {
    const directoryPath = brandingLogoStorage.saveDirectory(
      req.body?.directoryPath,
      getBrandingLogoStorageRoots()
    );
    return res.json({ ...getBrandingLogoStorageResponse(), directoryPath });
  } catch (error) {
    console.error("Failed to save brand logo storage folder", error);
    return res.status(error.statusCode || 500).json({
      error: error.message || "Unable to save brand logo storage folder.",
    });
  }
});

app.post("/admin/branding/logo-storage/migrate", verifyAdmin, (req, res) => {
  try {
    const brandingConfig = getBrandingConfig();
    const allowedRoots = getBrandingLogoStorageRoots();
    let migration;
    if (typeof req.body?.filename === "string") {
      migration = brandingLogoStorage.migrateBrandingFile(
        req.body.assetType,
        req.body.filename,
        req.body.sourceDirectory,
        allowedRoots,
        brandingConfig
      );
    } else {
      const assetType = req.body?.assetType || "logo";
      if (!["logo", "favicon"].includes(assetType)) {
        return res.status(400).json({ error: "Choose either the website logo or favicon to migrate." });
      }
      migration = brandingLogoStorage.migrateBrandingAsset(
        brandingConfig[assetType],
        allowedRoots,
        assetType === "favicon" ? "website favicon" : "website logo",
        brandingConfig
      );
    }
    return res.json({ ...getBrandingLogoStorageResponse(), migration });
  } catch (error) {
    console.error("Failed to migrate the brand logo", error);
    return res.status(error.statusCode || 500).json({
      error: error.message || "Unable to migrate the brand logo.",
    });
  }
});

app.delete("/admin/branding/logo-storage/files", verifyAdmin, (req, res) => {
  try {
    const brandingConfig = getBrandingConfig();
    const { assetType, filename, sourceDirectory } = req.body || {};
    const { brandingConfig: nextBrandingConfig, clearedFields } =
      brandingLogoStorage.clearBrandingFileReferences(brandingConfig, filename, sourceDirectory);
    const deletion = brandingLogoStorage.deleteBrandingFile(
      assetType,
      filename,
      sourceDirectory,
      getBrandingLogoStorageRoots(),
      nextBrandingConfig
    );
    if (clearedFields.length) {
      saveBrandingConfig(nextBrandingConfig);
    }
    return res.json({
      ...getBrandingLogoStorageResponse(),
      deletion,
      brandingConfig: nextBrandingConfig,
    });
  } catch (error) {
    console.error("Failed to delete an old branding file", error);
    return res.status(error.statusCode || 500).json({
      error: error.message || "Unable to delete the branding file.",
    });
  }
});

const pickUploadedFile = (files, fieldName) => {
  if (!Array.isArray(files)) {
    return null;
  }

  return files.find((file) => file && file.fieldname === fieldName) || null;
};

const validatePageContentImageFiles = async (files) => {
  try {
    for (const [field, file] of files) {
      const metadata = await sharp(file.path, { failOn: "error" }).metadata();
      const isCardIcon = field.endsWith("CardIcon");
      const maxWidth = isCardIcon ? 1024 : 4096;
      const maxHeight = isCardIcon ? 1024 : 2160;
      const maxBytes = isCardIcon ? 1024 * 1024 : 3 * 1024 * 1024;
      const extension = path.extname(file.originalname).toLowerCase();
      const extensionMatchesFormat =
        (metadata.format === "png" && extension === ".png") ||
        (metadata.format === "jpeg" && [".jpg", ".jpeg"].includes(extension));
      if (
        file.size > maxBytes ||
        !["png", "jpeg"].includes(metadata.format) ||
        !extensionMatchesFormat ||
        !metadata.width ||
        !metadata.height ||
        metadata.width > maxWidth ||
        metadata.height > maxHeight
      ) {
        const error = new Error(
          isCardIcon
            ? "Card icon must be a PNG or JPEG no larger than 1 MB or 1024 x 1024 pixels."
            : "Hero image must be a PNG or JPEG no larger than 3 MB or 4096 x 2160 pixels."
        );
        error.statusCode = 400;
        throw error;
      }
    }
  } catch (error) {
    for (const [, file] of files) {
      try {
        fs.unlinkSync(file.path);
      } catch (cleanupError) {
        if (cleanupError.code !== "ENOENT") throw cleanupError;
      }
    }
    if (!error.statusCode) {
      error.statusCode = 400;
      error.message = "The uploaded page image is not a valid PNG or JPEG.";
    }
    throw error;
  }
};

app.post(
  "/admin/branding",
  verifyAdmin,
  handleBrandingUpload,
  async (req, res) => {
    try {
      const nextConfig = { ...getBrandingConfig() };
      const uploadedFiles = Array.isArray(req.files) ? req.files : [];
      const logoFile = pickUploadedFile(uploadedFiles, "logo");
      const faviconFile = pickUploadedFile(uploadedFiles, "favicon");
      const watermarkLogoFile = pickUploadedFile(uploadedFiles, "watermarkLogo");
      const watermarkFaviconFile = pickUploadedFile(uploadedFiles, "watermarkFavicon");
      const heroBannerFile = pickUploadedFile(uploadedFiles, "heroBanner");
      const customerBannerFile = pickUploadedFile(uploadedFiles, "customerBanner");
      const contributorBannerFile = pickUploadedFile(uploadedFiles, "contributorBanner");
      const profileIconCustomerFile = pickUploadedFile(uploadedFiles, "profileIconCustomer");
      const profileIconContributorFile = pickUploadedFile(uploadedFiles, "profileIconContributor");
      const profileIconAdminFile = pickUploadedFile(uploadedFiles, "profileIconAdmin");
      const companyPageHeroFiles = COMPANY_PAGE_HERO_FIELDS
        .map((field) => [field, pickUploadedFile(uploadedFiles, field)])
        .filter(([, file]) => file);
      const pageContentImageFiles = PAGE_CONTENT_IMAGE_TYPES
        .map((field) => [field, pickUploadedFile(uploadedFiles, field)])
        .filter(([, file]) => file);
      await validatePageContentImageFiles(pageContentImageFiles);

      if (logoFile) {
        nextConfig.logo = `/api/files/branding/${logoFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(logoFile.filename, logoFile.destination);
      }

      if (faviconFile) {
        nextConfig.favicon = `/api/files/branding/${faviconFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(faviconFile.filename, faviconFile.destination);
      }

      if (watermarkLogoFile) {
        nextConfig.watermarkLogo = `/api/files/branding/${watermarkLogoFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          watermarkLogoFile.filename,
          watermarkLogoFile.destination,
          "watermarkLogo"
        );
      }

      if (watermarkFaviconFile) {
        nextConfig.watermarkFavicon = `/api/files/branding/${watermarkFaviconFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          watermarkFaviconFile.filename,
          watermarkFaviconFile.destination,
          "watermarkFavicon"
        );
      }

      if (heroBannerFile) {
        nextConfig.heroBanner = `/api/files/branding/${encodeURIComponent(heroBannerFile.filename)}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          heroBannerFile.filename,
          heroBannerFile.destination,
          "heroBanner"
        );
      }

      if (customerBannerFile) {
        nextConfig.customerBanner = `/api/files/branding/${encodeURIComponent(customerBannerFile.filename)}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          customerBannerFile.filename,
          customerBannerFile.destination,
          "customerBanner"
        );
      }

      if (contributorBannerFile) {
        nextConfig.contributorBanner = `/api/files/branding/${encodeURIComponent(contributorBannerFile.filename)}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          contributorBannerFile.filename,
          contributorBannerFile.destination,
          "contributorBanner"
        );
      }

      if (profileIconCustomerFile) {
        nextConfig.profileIconCustomer = `/api/files/branding/${profileIconCustomerFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          profileIconCustomerFile.filename,
          profileIconCustomerFile.destination,
          "profileIconCustomer"
        );
      }

      if (profileIconContributorFile) {
        nextConfig.profileIconContributor = `/api/files/branding/${profileIconContributorFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          profileIconContributorFile.filename,
          profileIconContributorFile.destination,
          "profileIconContributor"
        );
      }

      if (profileIconAdminFile) {
        nextConfig.profileIconAdmin = `/api/files/branding/${profileIconAdminFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          profileIconAdminFile.filename,
          profileIconAdminFile.destination,
          "profileIconAdmin"
        );
      }

      companyPageHeroFiles.forEach(([field, file]) => {
        nextConfig[field] = `/api/files/branding/${file.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(file.filename, file.destination, field);
      });
      pageContentImageFiles.forEach(([field, file]) => {
        nextConfig[field] = `/api/files/branding/${encodeURIComponent(file.filename)}`;
        brandingLogoStorage.recordBrandingAssetDirectory(file.filename, file.destination, field);
      });

      if (profileIconCustomerFile || profileIconContributorFile || profileIconAdminFile) {
        nextConfig.profileIconsVersion = Date.now();
      }

      // Accept optional hero text fields from the branding form
      try {
        if (req.body && typeof req.body === 'object') {
          if (typeof req.body.heroBadge === 'string') nextConfig.heroBadge = req.body.heroBadge;
          if (typeof req.body.heroHeadingLine1 === 'string') nextConfig.heroHeadingLine1 = req.body.heroHeadingLine1;
          if (typeof req.body.heroHeadingLine2 === 'string') nextConfig.heroHeadingLine2 = req.body.heroHeadingLine2;
          if (typeof req.body.heroParagraph === 'string') nextConfig.heroParagraph = req.body.heroParagraph;
          if (typeof req.body.topTab === 'string') nextConfig.topTab = req.body.topTab;
        }
      } catch (err) {
        console.warn('Failed to read hero text fields from request body', err.message || err);
      }

      saveBrandingConfig(nextConfig);
      res.json(nextConfig);
    } catch (err) {
      console.error("Failed to update branding", err.message || err);
      res.status(500).json({ error: err.message || "Failed to update branding" });
    }
  }
);

app.delete("/admin/branding/company-page-hero/:slug", verifyAdmin, async (req, res) => {
  const heroField = `${String(req.params.slug || "").toLowerCase()}Hero`;
  if (!COMPANY_PAGE_HERO_FIELDS.includes(heroField)) {
    return res.status(400).json({ error: "Choose a valid company page hero image." });
  }

  try {
    const nextConfig = { ...getBrandingConfig() };
    const currentHeroUrl = nextConfig[heroField];
    const referencedElsewhere = currentHeroUrl && Object.entries(nextConfig)
      .some(([key, value]) => key !== heroField && value === currentHeroUrl);
    if (currentHeroUrl && !referencedElsewhere) {
      brandingLogoStorage.removeBrandingAssetFile(currentHeroUrl, getBrandingLogoStorageRoots());
    }
    delete nextConfig[heroField];
    saveBrandingConfig(nextConfig);
    return res.json(nextConfig);
  } catch (error) {
    console.error(`Failed to delete ${heroField} image`, error.message || error);
    return res.status(error.statusCode || 500).json({ error: error.message || "Failed to delete the company page hero image." });
  }
});

app.delete("/admin/branding/page-content-image/:slug/:kind", verifyAdmin, (req, res) => {
  const imageField = PAGE_CONTENT_IMAGE_FIELDS[req.params.slug]?.[req.params.kind];
  if (!imageField) {
    return res.status(400).json({ error: "Choose a valid page content image." });
  }

  const { imageUrl } = req.body || {};
  if (typeof imageUrl !== "string" || !/^\/api\/files\/branding\/[^/?#\\\u0000-\u001f]+$/.test(imageUrl)) {
    return res.status(400).json({ error: "Choose a valid branding image URL." });
  }

  try {
    const nextConfig = { ...getBrandingConfig() };
    const wasConfigured = nextConfig[imageField] === imageUrl;
    if (wasConfigured) delete nextConfig[imageField];

    const referencedElsewhere = Object.values(nextConfig).includes(imageUrl);
    if (!referencedElsewhere) {
      brandingLogoStorage.removeBrandingAssetFile(imageUrl, getBrandingLogoStorageRoots());
    }
    if (wasConfigured) saveBrandingConfig(nextConfig);
    return res.json({ deleted: true, brandingConfig: nextConfig });
  } catch (error) {
    console.error(`Failed to delete ${imageField} image`, error.message || error);
    return res.status(error.statusCode || 500).json({
      error: error.message || "Failed to delete the page content image.",
    });
  }
});

app.post(
  "/admin/branding/profile-icons",
  verifyAdmin,
  (req, res, next) => {
    profileIconUpload.fields([
      { name: "profileIconCustomer", maxCount: 1 },
      { name: "profileIconContributor", maxCount: 1 },
      { name: "profileIconAdmin", maxCount: 1 }
    ])(req, res, (err) => {
      if (err) {
        console.error("Profile icon upload error", err.message || err);
        return res.status(400).json({ error: err.message || "Profile icon upload failed" });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const nextConfig = { ...getBrandingConfig() };
      const uploadedFiles = req.files || {};
      const customerFile = uploadedFiles.profileIconCustomer?.[0];
      const contributorFile = uploadedFiles.profileIconContributor?.[0];
      const adminFile = uploadedFiles.profileIconAdmin?.[0];

      if (!customerFile && !contributorFile && !adminFile) {
        return res.status(400).json({ error: "Choose at least one profile icon PNG to upload." });
      }

      if (customerFile) {
        nextConfig.profileIconCustomer = `/api/files/branding/${customerFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          customerFile.filename,
          customerFile.destination,
          "profileIconCustomer"
        );
      }
      if (contributorFile) {
        nextConfig.profileIconContributor = `/api/files/branding/${contributorFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          contributorFile.filename,
          contributorFile.destination,
          "profileIconContributor"
        );
      }
      if (adminFile) {
        nextConfig.profileIconAdmin = `/api/files/branding/${adminFile.filename}`;
        brandingLogoStorage.recordBrandingAssetDirectory(
          adminFile.filename,
          adminFile.destination,
          "profileIconAdmin"
        );
      }
      nextConfig.profileIconsVersion = Date.now();
      saveBrandingConfig(nextConfig);
      res.json(nextConfig);
    } catch (err) {
      console.error("Failed to save profile icons", err.message || err);
      res.status(500).json({ error: err.message || "Failed to save profile icons" });
    }
  }
);

app.delete("/admin/branding/profile-icon", verifyAdmin, async (req, res) => {
  try {
    const nextConfig = { ...getBrandingConfig() };
    const allowedRoots = getBrandingLogoStorageRoots();
    const profileIconField = req.body?.assetType;
    if (!PROFILE_ICON_FIELDS.includes(profileIconField)) {
      return res.status(400).json({ error: "Choose a valid profile icon to delete." });
    }

    const assetUrl = nextConfig[profileIconField];
    const assetDetails = brandingLogoStorage.getLogoDetails(assetUrl);
    delete nextConfig[profileIconField];
    const fileIsStillActive = assetDetails && Object.entries(nextConfig).some(([key, value]) => (
      key !== "profileIconsVersion" &&
      brandingLogoStorage.getLogoDetails(value)?.filename === assetDetails.filename
    ));
    if (assetUrl && !fileIsStillActive) {
      brandingLogoStorage.removeBrandingAssetFile(assetUrl, allowedRoots);
    }
    if (PROFILE_ICON_FIELDS.some((key) => nextConfig[key])) {
      nextConfig.profileIconsVersion = Date.now();
    } else {
      delete nextConfig.profileIconsVersion;
    }

    saveBrandingConfig(nextConfig);
    return res.json({
      ...getBrandingLogoStorageResponse(),
      brandingConfig: nextConfig,
    });
  } catch (err) {
    console.error("Failed to delete a profile icon", err.message || err);
    res.status(500).json({ error: err.message || "Failed to delete the profile icon" });
  }
});

app.delete("/admin/branding/profile-icons", verifyAdmin, async (req, res) => {
  try {
    const nextConfig = { ...getBrandingConfig() };
    const allowedRoots = getBrandingLogoStorageRoots();
    PROFILE_ICON_FIELDS.forEach((key) => {
      brandingLogoStorage.removeBrandingAssetFile(nextConfig[key], allowedRoots);
      delete nextConfig[key];
    });
    delete nextConfig.profileIconsVersion;
    saveBrandingConfig(nextConfig);
    return res.json(nextConfig);
  } catch (err) {
    console.error("Failed to restore default profile icons", err.message || err);
    return res.status(500).json({ error: err.message || "Failed to restore default profile icons" });
  }
});

app.delete("/admin/branding/hero-banner", verifyAdmin, async (req, res) => {
  try {
    const nextConfig = { ...getBrandingConfig() };
    brandingLogoStorage.removeBrandingAssetFile(nextConfig.heroBanner, getBrandingLogoStorageRoots());
    delete nextConfig.heroBanner;
    saveBrandingConfig(nextConfig);
    res.json(nextConfig);
  } catch (err) {
    console.error("Failed to reset hero banner", err.message || err);
    res.status(500).json({ error: err.message || "Failed to reset hero banner" });
  }
});

app.get("/admin/assets/location", verifyAdmin, async (req, res) => {
  try {
    const connections = assetStorageConnections.get();
    const assetCardCountHint = Number(req.query.assetCardCount);
    const thumbnailCardCountHint = Number(req.query.thumbnailCardCount);
    const minimumAssetCardCount = Math.max(1, connections.assetLocations.length);
    const minimumThumbnailCardCount = Math.max(1, connections.thumbnailLocations.length);
    const cardCounts = assetStorageCardCounts.get(req.user.id, {
      assets: minimumAssetCardCount,
      thumbnails: minimumThumbnailCardCount,
    }, {
      assets: Math.max(minimumAssetCardCount, Number.isInteger(assetCardCountHint) && assetCardCountHint <= 99 ? assetCardCountHint : 1),
      thumbnails: Math.max(minimumThumbnailCardCount, Number.isInteger(thumbnailCardCountHint) && thumbnailCardCountHint <= 9 ? thumbnailCardCountHint : 1),
    });
    const uploadFolderPath = connections.assetRoot || connections.assetLocations.find(Boolean)?.path || "";
    const thumbnailFolderPath = connections.thumbnailRoot || connections.thumbnailLocations.find(Boolean)?.path || "";
    const getFolderSizeBytes = (directoryPath) => {
      let folderSizeBytes = 0;
      if (directoryPath && fs.existsSync(directoryPath)) {
        const pendingDirectories = [directoryPath];
        while (pendingDirectories.length > 0) {
          const currentDirectory = pendingDirectories.pop();
          for (const entry of fs.readdirSync(currentDirectory, { withFileTypes: true })) {
            const entryPath = path.join(currentDirectory, entry.name);
            if (entry.isDirectory()) {
              pendingDirectories.push(entryPath);
            } else if (entry.isFile()) {
              folderSizeBytes += fs.statSync(entryPath).size;
            }
          }
        }
      }
      return folderSizeBytes;
    };
    const getDriveFreeBytes = (directoryPath) => {
      if (!directoryPath || !fs.existsSync(directoryPath)) return 0;
      const driveStats = fs.statfsSync(directoryPath);
      return Number(driveStats.bsize || 0) * Number(driveStats.bavail || 0);
    };
    const folderSizeBytes = getFolderSizeBytes(uploadFolderPath);
    const thumbnailFolderSizeBytes = getFolderSizeBytes(thumbnailFolderPath);
    const getLocationDetails = (locations) => locations.map((location) => {
      if (!location) return null;
      return {
        ...location,
        exists: fs.existsSync(location.path),
        folderSizeBytes: getFolderSizeBytes(location.path),
        driveFreeBytes: getDriveFreeBytes(location.path),
      };
    });
    res.json({
      uploadFolderPath,
      exists: Boolean(uploadFolderPath && fs.existsSync(uploadFolderPath)),
      folderSizeBytes,
      thumbnailFolderPath,
      thumbnailFolderSizeBytes,
      thumbnailFolderExists: Boolean(thumbnailFolderPath && fs.existsSync(thumbnailFolderPath)),
      driveFreeBytes: getDriveFreeBytes(uploadFolderPath),
      connections,
      cardConnections: assetStorageCardConnections.get(),
      cardCounts,
      assetLocations: getLocationDetails(connections.assetLocations),
      thumbnailLocations: getLocationDetails(connections.thumbnailLocations),
    });
  } catch (error) {
    console.error("Failed to resolve upload folder path", error);
    res.status(500).json({ error: "Unable to resolve upload folder path" });
  }
});

app.put("/admin/assets/card-counts", verifyAdmin, (req, res) => {
  try {
    const { type, count } = req.body || {};
    if (!["assets", "thumbnails"].includes(type)) {
      return res.status(400).json({ error: "Choose either assets or thumbnails." });
    }
    const connections = assetStorageConnections.get();
    const locations = type === "assets" ? connections.assetLocations : connections.thumbnailLocations;
    const cardCounts = assetStorageCardCounts.set(
      req.user.id,
      type,
      count,
      Math.max(1, locations.length)
    );
    return res.json({ cardCounts });
  } catch (error) {
    console.error("Failed to update storage-card counts", error);
    return res.status(400).json({ error: error.message || "Unable to update storage-card counts" });
  }
});

app.put("/admin/assets/connections", verifyAdmin, async (req, res) => {
  const changes = {};
  if (typeof req.body?.assets === "boolean") changes.assets = req.body.assets;
  if (typeof req.body?.thumbnails === "boolean") changes.thumbnails = req.body.thumbnails;
  if (!Object.keys(changes).length) {
    return res.status(400).json({ error: "Provide an assets or thumbnails boolean connection setting." });
  }

  try {
    return res.json({ connections: assetStorageConnections.update(changes) });
  } catch (error) {
    console.error("Failed to update asset storage connections", error);
    return res.status(500).json({ error: "Unable to update asset storage connections" });
  }
});

app.put("/admin/assets/card-connections", verifyAdmin, (req, res) => {
  const { storage, locationNumber, connected } = req.body || {};
  try {
    return res.json({
      cardConnections: assetStorageCardConnections.update(storage, locationNumber, connected),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ error: error.message });
    }
    console.error("Failed to update storage-card connection", error);
    return res.status(500).json({ error: "Unable to update storage-card connection" });
  }
});

app.get("/admin/assets/folder-browser", verifyAdmin, (req, res) => {
  try {
    const roots = getBrandingLogoStorageRoots();
    if (typeof req.query.path !== "string" || !req.query.path) {
      return res.json({
        roots: roots.map((rootPath) => ({
          path: rootPath,
          name: process.platform === "darwin" && rootPath === path.parse(rootPath).root
            ? "Macintosh HD (System Drive)"
            : path.basename(rootPath) || rootPath,
        })),
      });
    }
    return res.json(browseStorageDirectory(req.query.path, roots));
  } catch (error) {
    console.error("Failed to browse storage folders", error);
    return res.status(error.code ? 500 : 400).json({ error: error.message || "Unable to browse storage folders" });
  }
});

app.post("/admin/assets/folder-browser", verifyAdmin, (req, res) => {
  try {
    const roots = getBrandingLogoStorageRoots();
    const createdDirectory = createStorageDirectory(req.body?.path, req.body?.name, roots);
    return res.status(201).json(createdDirectory);
  } catch (error) {
    console.error("Failed to create storage folder", error);
    return res.status(error.statusCode || (error.code ? 500 : 400)).json({
      error: error.message || "Unable to create storage folder.",
    });
  }
});

app.post("/admin/assets/locations", verifyAdmin, (req, res) => {
  try {
    const { type, path: selectedPath } = req.body || {};
    if (!["assets", "thumbnails"].includes(type)) {
      return res.status(400).json({ error: "Choose either an assets or thumbnails location." });
    }
    const configuredRoots = assetStorageConnections.getConfiguredStorageRoots();
    const roots = getAllowedStorageRoots({
      currentRoots: [
        ...configuredRoots.assetLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
        ...configuredRoots.thumbnailLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
      ],
    });
    const canonicalPath = resolveAllowedDirectory(selectedPath, roots);
    const allLocations = [
      ...configuredRoots.assetLocations.filter(Boolean).map((location) => ({ ...location, type: "assets" })),
      ...configuredRoots.thumbnailLocations.filter(Boolean).map((location) => ({ ...location, type: "thumbnails" })),
    ];
    const overlaps = allLocations.some(({ path: otherPath, type: otherType }) => {
      if (otherType === type && path.resolve(otherPath) === canonicalPath) return false;
      const relative = path.relative(otherPath, canonicalPath);
      const reverse = path.relative(canonicalPath, otherPath);
      return relative === "" || reverse === "" ||
        (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)) ||
        (!reverse.startsWith(`..${path.sep}`) && reverse !== ".." && !path.isAbsolute(reverse));
    });
    if (overlaps) {
      return res.status(400).json({ error: "Assets and thumbnails must use separate, non-overlapping folders." });
    }
    const connections = assetStorageConnections.addLocation(type, canonicalPath);
    return res.status(201).json({
      locations: type === "assets" ? connections.assetLocations : connections.thumbnailLocations,
      connections,
    });
  } catch (error) {
    const status = error.code === "STORAGE_LOCATION_LIMIT" ? 409 : error instanceof TypeError ? 400 : 400;
    console.error("Failed to add asset storage location", error);
    return res.status(status).json({ error: error.message || "Unable to add storage location" });
  }
});

app.put("/admin/assets/location-card", verifyAdmin, async (req, res) => {
  try {
    const { type, locationNumber, path: selectedPath } = req.body || {};
    if (!["assets", "thumbnails"].includes(type) || !Number.isInteger(locationNumber)) {
      return res.status(400).json({ error: "Choose a valid storage card and folder." });
    }
    const configuredRoots = assetStorageConnections.getConfiguredStorageRoots();
    const roots = getAllowedStorageRoots({
      currentRoots: [
        ...configuredRoots.assetLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
        ...configuredRoots.thumbnailLocations.filter(Boolean).map(({ path: locationPath }) => locationPath),
      ],
    });
    const canonicalPath = resolveAllowedDirectory(selectedPath, roots);
    const current = assetStorageConnections.get();
    const otherLocations = [
      ...current.assetLocations.filter(Boolean).map((location, index) => ({ ...location, type: "assets", index })),
      ...current.thumbnailLocations.filter(Boolean).map((location, index) => ({ ...location, type: "thumbnails", index })),
    ];
    const overlaps = otherLocations.some(({ path: otherPath, type: otherType, index }) => {
      if (otherType === type && index === locationNumber - 1) return false;
      const relative = path.relative(otherPath, canonicalPath);
      const reverse = path.relative(canonicalPath, otherPath);
      return relative === "" || reverse === "" ||
        (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)) ||
        (!reverse.startsWith(`..${path.sep}`) && reverse !== ".." && !path.isAbsolute(reverse));
    });
    if (overlaps) {
      return res.status(400).json({ error: "Assets and thumbnails must use separate, non-overlapping folders." });
    }
    const currentLocations = type === "assets" ? current.assetLocations : current.thumbnailLocations;
    const targetLocationBeforeSave = currentLocations[locationNumber - 1];
    const currentDefaultId = type === "assets" ? current.defaultAssetLocationId : current.defaultThumbnailLocationId;
    const connections = assetStorageConnections.setLocation(type, locationNumber, canonicalPath);
    const defaultLocationId = type === "assets"
      ? connections.defaultAssetLocationId
      : connections.defaultThumbnailLocationId;
    const savedLocation = (type === "assets" ? connections.assetLocations : connections.thumbnailLocations)[locationNumber - 1];
    const targetWasOrBecameDefault = savedLocation?.id === defaultLocationId &&
      (targetLocationBeforeSave?.id === currentDefaultId || !currentDefaultId);
    if (targetWasOrBecameDefault) updateStorageRootInEnv(type, canonicalPath);
    const backgroundQueueReady = type === "thumbnails"
      ? thumbnailQueue.isRunning || await thumbnailQueue.initialize()
      : true;
    return res.json({ connections, backgroundQueueReady });
  } catch (error) {
    console.error("Failed to save storage-card folder", error);
    const status = error.code === "STORAGE_LOCATION_DUPLICATE" ? 409 : error instanceof TypeError ? 400 : 400;
    return res.status(status).json({ error: error.message || "Unable to save storage-card folder" });
  }
});

app.delete("/admin/assets/locations", verifyAdmin, (req, res) => {
  const { type, locationId, locationNumber } = req.body || {};
  if (
    !["assets", "thumbnails"].includes(type) ||
    locationId !== null && typeof locationId !== "string" ||
    !Number.isInteger(locationNumber) ||
    locationNumber < 2
  ) {
    return res.status(400).json({ error: "Choose a valid additional storage location to delete." });
  }

  try {
    const current = assetStorageConnections.get();
    const locations = type === "assets" ? current.assetLocations : current.thumbnailLocations;
    const selectedLocation = locations[locationNumber - 1];
    if (locationId && selectedLocation?.id !== locationId) {
      return res.status(404).json({ error: "The selected storage location was not found." });
    }
    if (!locationId && selectedLocation) {
      return res.status(409).json({ error: "This storage card has a registered folder and cannot be deleted as an empty card." });
    }
    const connections = assetStorageConnections.removeLocationAt(type, locationNumber);
    if (locationId) updateStorageRootsInEnv(connections.assetsRoot, connections.thumbnailStoragePath);
    const cardConnections = assetStorageCardConnections.remove(type, locationNumber);
    const remainingLocations = type === "assets" ? connections.assetLocations : connections.thumbnailLocations;
    const minimumCount = Math.max(1, remainingLocations.length);
    const currentCounts = assetStorageCardCounts.get(req.user.id, {
      assets: Math.max(1, current.assetLocations.length),
      thumbnails: Math.max(1, current.thumbnailLocations.length),
    });
    const cardCounts = assetStorageCardCounts.set(
      req.user.id,
      type,
      Math.max(minimumCount, currentCounts[type] - 1),
      minimumCount
    );
    return res.json({ connections, cardConnections, cardCounts });
  } catch (error) {
    console.error("Failed to delete asset storage location", error);
    const status = error.code === "STORAGE_LOCATION_NOT_FOUND" ? 404 : error instanceof TypeError ? 400 : 500;
    return res.status(status).json({ error: error.message || "Unable to delete storage location" });
  }
});

app.put("/admin/assets/locations/default", verifyAdmin, async (req, res) => {
  try {
    const { type, locationId } = req.body || {};
    if (!["assets", "thumbnails"].includes(type) || typeof locationId !== "string") {
      return res.status(400).json({ error: "Choose a valid storage location to make the default." });
    }
    const current = assetStorageConnections.get();
    const isAssets = type === "assets";
    const selected = (isAssets ? current.assetLocations : current.thumbnailLocations)
      .find(({ id }) => id === locationId);
    if (!selected) return res.status(404).json({ error: "The selected storage location was not found." });
    const assetRoot = isAssets ? selected.path : current.assetRoot;
    const thumbnailRoot = isAssets ? current.thumbnailRoot : selected.path;
    if (!assetRoot || !thumbnailRoot) {
      return res.status(400).json({ error: "Add both an Assets location and a Thumbnails location first." });
    }
    updateStorageRootsInEnv(assetRoot, thumbnailRoot);
    const connections = assetStorageConnections.setDefault(type, locationId);
    const backgroundQueueReady = type === "thumbnails"
      ? thumbnailQueue.isRunning || await thumbnailQueue.initialize()
      : true;
    return res.json({ connections, backgroundQueueReady });
  } catch (error) {
    console.error("Failed to set default asset storage location", error);
    return res.status(error.code === "STORAGE_LOCATION_LIMIT" ? 409 : 400)
      .json({ error: error.message || "Unable to set the default storage location" });
  }
});

app.put("/admin/assets/locations", verifyAdmin, async (req, res) => {
  try {
    const configuredRoots = assetStorageConnections.getConfiguredStorageRoots();
    const roots = getAllowedStorageRoots({
      currentRoots: [
        configuredRoots.assetsRoot || assetThumbnails.getOriginalAssetStorageRoot(),
        configuredRoots.thumbnailStoragePath,
      ],
    });
    const locations = validateStorageRootPair(req.body?.assetRoot, req.body?.thumbnailRoot, roots);
    updateStorageRootsInEnv(locations.assetRoot, locations.thumbnailRoot);
    const settings = assetStorageConnections.update({
      ...locations,
      assets: true,
      thumbnails: true,
    });
    const backgroundQueueReady = thumbnailQueue.isRunning || await thumbnailQueue.initialize();
    return res.json({
      assetRoot: assetThumbnails.getOriginalAssetStorageRoot(),
      thumbnailRoot: assetThumbnails.getThumbnailStorageRoot(),
      connections: settings,
      backgroundQueueReady,
    });
  } catch (error) {
    console.error("Failed to update asset storage locations", error);
    return res.status(error.code ? 500 : 400).json({ error: error.message || "Unable to update asset storage locations" });
  }
});

app.get("/admin/database/location", verifyAdmin, async (req, res) => {
  const databaseHost = process.env.DB_HOST || process.env.PGHOST || "localhost";
  const databasePort = Number(process.env.DB_PORT || 5432);
  const databaseBackupFolder = path.resolve(__dirname, "..", "Database");

  try {
    const result = await pool.query(`
      SELECT
        current_database() AS database_name,
        current_setting('port', true) AS port,
        pg_database_size(current_database())::text AS database_size_bytes
    `);

    const databaseName = String(result.rows[0]?.database_name || process.env.DB_NAME || "stocksite");
    const configuredPort = Number(result.rows[0]?.port || databasePort || 5432);
    const directoryInfo = await resolvePostgresDataDirectory(pool, {
      host: databaseHost,
      environment: process.env
    });
    const databasePathIsLocal = directoryInfo.localDatabase;
    const [dataDirectoryStats, databaseBackupFolderStats] = await Promise.all([
      directoryInfo.dataDirectory && databasePathIsLocal
        ? getDirectoryStorageStats(directoryInfo.dataDirectory)
        : Promise.resolve({ directoryExists: false, folderSizeBytes: null, driveFreeBytes: null }),
      getDirectoryStorageStats(databaseBackupFolder)
    ]);
    const rawDatabaseSizeBytes = result.rows[0]?.database_size_bytes;
    const databaseSizeBytes = rawDatabaseSizeBytes == null ? null : Number(rawDatabaseSizeBytes);
    let databasePathError = directoryInfo.error;
    if (directoryInfo.dataDirectory && databasePathIsLocal && directoryInfo.source === "postgres") {
      if (!dataDirectoryStats.directoryExists) {
        databasePathError = "PostgreSQL reported this path, but the application backend cannot access it. Verify the backend runs on the database host and has filesystem read access.";
      } else if (dataDirectoryStats.folderSizeBytes === null) {
        databasePathError = "The application backend can locate the data directory but cannot read all its contents to calculate the folder size.";
      } else if (dataDirectoryStats.driveFreeBytes === null) {
        databasePathError = "The application backend can read the data directory, but filesystem free space is unavailable.";
      }
    }

    return res.json({
      connected: true,
      databaseName,
      host: databaseHost,
      port: configuredPort,
      databasePath: directoryInfo.dataDirectory,
      dataDirectory: directoryInfo.dataDirectory,
      databasePathError,
      databasePathSource: directoryInfo.source,
      databasePathIsLocal,
      databaseSizeBytes: Number.isSafeInteger(databaseSizeBytes) ? databaseSizeBytes : null,
      dataDirectoryExists: dataDirectoryStats.directoryExists,
      dataDirectorySizeBytes: dataDirectoryStats.directoryExists ? dataDirectoryStats.folderSizeBytes : null,
      dataDirectoryFreeBytes: dataDirectoryStats.directoryExists ? dataDirectoryStats.driveFreeBytes : null,
      databaseBackupFolder,
      databaseBackupFolderExists: databaseBackupFolderStats.directoryExists,
      databaseBackupFolderSizeBytes: databaseBackupFolderStats.folderSizeBytes,
      databaseBackupFolderFreeBytes: databaseBackupFolderStats.driveFreeBytes,
    });
  } catch (error) {
    console.error("Failed to check database connection", error);
    return res.status(200).json({
      connected: false,
      databaseName: process.env.DB_NAME || "stocksite",
      host: databaseHost,
      port: databasePort,
      databasePath: "",
      dataDirectory: "",
      databasePathError: "Unable to connect to the database.",
      databasePathSource: "unavailable",
      databasePathIsLocal: false,
      databaseSizeBytes: null,
      dataDirectoryExists: false,
      databaseBackupFolder,
      databaseBackupFolderExists: fs.existsSync(databaseBackupFolder),
      databaseBackupFolderSizeBytes: null,
      databaseBackupFolderFreeBytes: null,
      error: "Unable to connect to the database."
    });
  }
});

app.get("/admin/payment-settings", verifyAdmin, async (req, res) => {
  try {
    res.json(getPaymentSettings());
  } catch (err) {
    console.error("Failed to read payment settings", err.message || err);
    res.status(500).json({ error: err.message || "Failed to read payment settings" });
  }
});

app.get("/payment-settings", async (req, res) => {
  try {
    const paymentSettings = getPaymentSettings();
    res.json({
      enabledGateways: paymentSettings.enabledGateways || [],
      googlePayId: paymentSettings["google pay"]?.identifier || ""
    });
  } catch (err) {
    console.error("Failed to read public payment settings", err.message || err);
    res.status(500).json({ error: err.message || "Failed to read public payment settings" });
  }
});

app.post("/admin/payment-settings", verifyAdmin, async (req, res) => {
  try {
    const previousSettings = getPaymentSettings();
    const deleteGateway = typeof req.body?.deleteGateway === "string"
      ? req.body.deleteGateway.trim()
      : "";
    const enabledGateways = Array.isArray(req.body?.enabledGateways)
      ? req.body.enabledGateways
      : null;

    if (deleteGateway) {
      const gatewayKey = deleteGateway.toLowerCase();
      const deletedGateways = [...new Set([
        ...(Array.isArray(previousSettings.deletedGateways) ? previousSettings.deletedGateways : []),
        deleteGateway
      ])];
      const nextConfig = { ...previousSettings, deletedGateways };
      delete nextConfig[gatewayKey];
      nextConfig.enabledGateways = (previousSettings.enabledGateways || [])
        .filter((gateway) => String(gateway).toLowerCase() !== gatewayKey);

      const saved = savePaymentSettings(nextConfig);
      await recordAdminAudit(
        req,
        'ADMIN_PAYMENT_UPDATED',
        `Admin deleted payment gateway ${deleteGateway}`,
        { gateway: deleteGateway, configured: Boolean(previousSettings[gatewayKey]) },
        { gateway: deleteGateway, deleted: true },
        { action: 'payment_gateway_deleted' }
      );
      return res.json(saved);
    }

    if (enabledGateways) {
      const nextConfig = {
        ...previousSettings,
        enabledGateways: [...new Set(enabledGateways.map((gateway) => String(gateway).trim()).filter(Boolean))],
      };

      const saved = savePaymentSettings(nextConfig);
      await recordAdminAudit(
        req,
        'ADMIN_PAYMENT_UPDATED',
        'Admin changed enabled payment gateways',
        { previousEnabledGateways: previousSettings.enabledGateways || [] },
        { enabledGateways: saved.enabledGateways || [] },
        { action: 'payment_gateways_changed' }
      );
      return res.json(saved);
    }

    const gateway = req.body?.gateway;
    const identifier = req.body?.identifier;
    if (!gateway || !identifier) {
      return res.status(400).json({ error: "Gateway and identifier are required or enabledGateways must be provided" });
    }

    const nextConfig = { ...getPaymentSettings(), [gateway.toLowerCase()]: { gateway, identifier } };
    const saved = savePaymentSettings(nextConfig);
    await recordAdminAudit(req, 'ADMIN_PAYMENT_UPDATED', `Admin changed payment configuration for ${gateway}`, { gateway: previousSettings[gateway.toLowerCase()]?.gateway || null, configured: Boolean(previousSettings[gateway.toLowerCase()]) }, { gateway, configured: true }, { action: 'payment_settings_changed' });
    res.json(saved);
  } catch (err) {
    console.error("Failed to save payment settings", err.message || err);
    res.status(500).json({ error: err.message || "Failed to save payment settings" });
  }
});

app.get("/admin/otp-settings", verifyAdmin, async (req, res) => {
  try {
    const otpSettingsFile = path.join(__dirname, "uploads", "otp-settings.json");
    res.json({ ...getOtpSettings(), is_saved: fs.existsSync(otpSettingsFile) });
  } catch (err) {
    console.error("Failed to read OTP settings", err.message || err);
    res.status(500).json({ error: err.message || "Failed to read OTP settings" });
  }
});

app.post("/admin/otp-settings", verifyAdmin, async (req, res) => {
  try {
    const nextConfig = {
      ...getOtpSettings(),
      ...req.body,
      valid_minutes: Number(req.body?.valid_minutes ?? getOtpSettings().valid_minutes) || 10,
    };

    if (req.body?.default_recipient !== undefined && typeof req.body.default_recipient !== "string") {
      return res.status(400).json({ error: "default_recipient must be a string" });
    }

    if (req.body?.bcc_recipients !== undefined && typeof req.body.bcc_recipients !== "string") {
      return res.status(400).json({ error: "bcc_recipients must be a string" });
    }

    const saved = saveOtpSettings(nextConfig);
    res.json({ ...saved, is_saved: true });
  } catch (err) {
    console.error("Failed to save OTP settings", err.message || err);
    res.status(500).json({ error: err.message || "Failed to save OTP settings" });
  }
});

app.use("/admin/admin-email", createAdminEmailSettingsRouter({
  pool,
  verifyAdmin,
  sendMail,
  getOtpSettings,
}));

app.get("/admin/sitemap-settings", verifyAdmin, (req, res) => {
  try {
    return res.json(sitemapSettings.get());
  } catch (error) {
    console.error("Failed to load sitemap settings", error);
    return res.status(500).json({ error: "Failed to load sitemap settings." });
  }
});

app.put("/admin/sitemap-settings", verifyAdmin, (req, res) => {
  try {
    return res.json(sitemapSettings.set(req.body?.path));
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ error: error.message });
    }
    console.error("Failed to save sitemap settings", error);
    return res.status(500).json({ error: "Failed to save sitemap settings." });
  }
});

app.get("/redirect-rules/resolve", async (req, res) => {
  try {
    const rule = await redirectRules.find(req.query.path || "/");
    return res.json({ target: rule?.redirect_to || null });
  } catch (error) {
    console.error("Failed to resolve redirect rule", error);
    return res.status(500).json({ error: "Failed to resolve redirect rule." });
  }
});

app.get("/admin/redirect-rules", verifyAdmin, async (_req, res) => {
  try {
    return res.json(await redirectRules.list());
  } catch (error) {
    console.error("Failed to load redirect rules", error);
    return res.status(500).json({ error: "Failed to load redirect rules." });
  }
});

app.post("/admin/redirect-rules", verifyAdmin, async (req, res) => {
  try {
    const rule = await redirectRules.create(req.body?.redirect_from, req.body?.redirect_to);
    return res.status(201).json(rule);
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ error: error.message });
    }
    if (error.code === "23505") {
      return res.status(409).json({ error: "A redirect rule already exists for this source URL." });
    }
    console.error("Failed to create redirect rule", error);
    return res.status(500).json({ error: "Failed to create redirect rule." });
  }
});

app.put("/admin/redirect-rules/:id/enabled", verifyAdmin, async (req, res) => {
  if (typeof req.body?.enabled !== "boolean") {
    return res.status(400).json({ error: "Enabled must be a boolean." });
  }
  try {
    const rule = await redirectRules.setEnabled(req.params.id, req.body.enabled);
    if (!rule) return res.status(404).json({ error: "Redirect rule not found." });
    return res.json(rule);
  } catch (error) {
    console.error("Failed to update redirect rule status", error);
    return res.status(500).json({ error: "Failed to update redirect rule status." });
  }
});

app.delete("/admin/redirect-rules/:id", verifyAdmin, async (req, res) => {
  try {
    const removed = await redirectRules.remove(req.params.id);
    if (!removed) return res.status(404).json({ error: "Redirect rule not found." });
    return res.json({ success: true });
  } catch (error) {
    console.error("Failed to delete redirect rule", error);
    return res.status(500).json({ error: "Failed to delete redirect rule." });
  }
});

app.use(createSitemapRouter({
  generator: sitemapGenerator,
  schedule: sitemapScheduler,
  verifyAdmin,
  pool,
}));
app.use(createPrivacyPolicyRouter({ pool, verifyAdmin }));
app.use(createTermsAndConditionsRouter({ pool, verifyAdmin }));
app.use(createCookiePolicyRouter({ pool, verifyAdmin }));
app.use(createHelpCenterRouter({ pool, verifyAdmin }));
app.use(createDevelopersRouter({ pool, verifyAdmin }));
app.use(createPartnersRouter({ pool, verifyAdmin }));
app.use(createCompanyPageContentRouter({ pool, verifyAdmin }));
app.use(createLinksScanRouter({
  scanner: linksScanner,
  verifyAdmin,
  allowedOrigins: allowedCorsOrigins,
  pool,
}));

// Card layout preferences - per admin user
app.get("/admin/card-layout-preferences", verifyAdmin, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const result = await pool.query(
      'SELECT card_layout_preferences FROM users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const preferences = result.rows[0].card_layout_preferences;
    res.json(preferences || {});
  } catch (err) {
    console.error("Failed to load card layout preferences", err.message || err);
    res.status(500).json({ error: err.message || "Failed to load preferences" });
  }
});

app.post("/admin/card-layout-preferences", verifyAdmin, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { cardOrder } = req.body;
    if (!Array.isArray(cardOrder)) {
      return res.status(400).json({ error: "cardOrder must be an array" });
    }

    await pool.query(
      'UPDATE users SET card_layout_preferences = $1 WHERE id = $2',
      [JSON.stringify({ cardOrder }), userId]
    );

    res.json({ success: true, cardOrder });
  } catch (err) {
    console.error("Failed to save card layout preferences", err.message || err);
    res.status(500).json({ error: err.message || "Failed to save preferences" });
  }
});

app.get("/admin/blog/drafts", verifyAdmin, async (req, res) => {
  try {
    const requestedStatus = ["published", "scheduled"].includes(req.query.status) ? req.query.status : "draft";
    const result = await pool.query(`
                  SELECT blog_drafts.id, blog_drafts.title, blog_drafts.slug, blog_drafts.excerpt,
                    blog_drafts.content, blog_drafts.category, blog_drafts.tags, blog_drafts.author,
                    blog_drafts.status, blog_drafts.publish_at AS "publishAt",
                    blog_drafts.seo_title AS "seoTitle", blog_drafts.seo_description AS "seoDescription",
                    blog_drafts.canonical_url AS "canonicalUrl", blog_drafts.allow_comments AS "allowComments",
                    blog_drafts.featured, blog_drafts.created_at AS "createdAt",
                    blog_drafts.updated_at AS "updatedAt",
               users.username AS "addedBy"
            FROM blog_drafts
            LEFT JOIN users ON users.id = blog_drafts.created_by
      WHERE blog_drafts.status = $1
      ORDER BY blog_drafts.updated_at DESC, blog_drafts.id DESC
    `, [requestedStatus]);
    res.json({ drafts: result.rows.map(sanitizeBlogRow) });
  } catch (error) {
    console.error("Failed to load blog drafts", error.message || error);
    res.status(500).json({ error: "Failed to load blog drafts" });
  }
});

app.get("/blog/posts", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT blog_drafts.id, blog_drafts.title, blog_drafts.slug, blog_drafts.excerpt,
             blog_drafts.content, blog_drafts.category, blog_drafts.tags, blog_drafts.author,
             blog_drafts.publish_at AS "publishAt", blog_drafts.updated_at AS "updatedAt",
             users.username AS "addedBy"
      FROM blog_drafts
      LEFT JOIN users ON users.id = blog_drafts.created_by
      WHERE blog_drafts.status = 'published'
      ORDER BY COALESCE(blog_drafts.publish_at, blog_drafts.updated_at) DESC, blog_drafts.id DESC
    `);
    res.json({ posts: result.rows.map(sanitizeBlogRow) });
  } catch (error) {
    console.error("Failed to load public blog posts", error.message || error);
    res.status(500).json({ error: "Failed to load public blog posts" });
  }
});

app.get("/blog/posts/:id", async (req, res) => {
  try {
    const blogId = Number(req.params.id);
    if (!Number.isInteger(blogId)) {
      return res.status(400).json({ error: "Invalid blog id" });
    }

    const result = await pool.query(`
      SELECT blog_drafts.id, blog_drafts.title, blog_drafts.slug, blog_drafts.excerpt,
             blog_drafts.content, blog_drafts.category, blog_drafts.tags, blog_drafts.author,
             blog_drafts.publish_at AS "publishAt", blog_drafts.updated_at AS "updatedAt",
             users.username AS "addedBy"
      FROM blog_drafts
      LEFT JOIN users ON users.id = blog_drafts.created_by
      WHERE blog_drafts.id = $1 AND blog_drafts.status = 'published'
    `, [blogId]);

    if (!result.rows[0]) {
      return res.status(404).json({ error: "Blog post not found" });
    }

    res.json({ post: sanitizeBlogRow(result.rows[0]) });
  } catch (error) {
    console.error("Failed to load public blog post", error.message || error);
    res.status(500).json({ error: "Failed to load public blog post" });
  }
});

app.get("/admin/blog/drafts/:id", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT blog_drafts.id, blog_drafts.title, blog_drafts.slug, blog_drafts.excerpt,
             blog_drafts.content, blog_drafts.category, blog_drafts.tags, blog_drafts.author,
             blog_drafts.status, blog_drafts.publish_at AS "publishAt",
             blog_drafts.seo_title AS "seoTitle", blog_drafts.seo_description AS "seoDescription",
             blog_drafts.canonical_url AS "canonicalUrl", blog_drafts.allow_comments AS "allowComments",
             blog_drafts.featured, blog_drafts.created_at AS "createdAt",
             blog_drafts.updated_at AS "updatedAt", users.username AS "addedBy"
      FROM blog_drafts
      LEFT JOIN users ON users.id = blog_drafts.created_by
      WHERE blog_drafts.id = $1
    `, [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: "Blog post not found" });
    res.json({ draft: sanitizeBlogRow(result.rows[0]) });
  } catch (error) {
    console.error("Failed to load blog post", error.message || error);
    res.status(500).json({ error: "Failed to load blog post" });
  }
});

app.post("/admin/blog/drafts", verifyAdmin, async (req, res) => {
  try {
    const {
      id, title = "", slug = "", excerpt = "", content = "", category = "", tags = "",
      author = "", status = "draft", publishAt = null, seoTitle = "", seoDescription = "", canonicalUrl = "",
      allowComments = true, featured = false
    } = req.body || {};
    const sanitizedContent = sanitizeBlogContent(content);
    const normalizedStatus = ["draft", "published", "scheduled"].includes(status) ? status : "draft";
    const values = [title, slug, excerpt, sanitizedContent, category, tags, author, normalizedStatus, publishAt || null, seoTitle, seoDescription, canonicalUrl, Boolean(allowComments), Boolean(featured), req.user?.id || null];
    const result = id
      ? await pool.query(`
          UPDATE blog_drafts
          SET title = $1, slug = $2, excerpt = $3, content = $4, category = $5, tags = $6,
              author = $7, status = $8, publish_at = $9, seo_title = $10, seo_description = $11,
              canonical_url = $12, allow_comments = $13, featured = $14, updated_at = NOW()
          WHERE id = $15
          RETURNING *
        `, [...values.slice(0, 14), id])
      : await pool.query(`
          INSERT INTO blog_drafts(
            title, slug, excerpt, content, category, tags, author, status, publish_at,
            seo_title, seo_description, canonical_url, allow_comments, featured, created_by
          ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          RETURNING *
        `, values);
    if (!result.rows[0]) return res.status(404).json({ error: "Draft not found" });
    res.status(id ? 200 : 201).json({ draft: result.rows[0] });
  } catch (error) {
    console.error("Failed to save blog draft", error.message || error);
    res.status(500).json({ error: "Failed to save blog draft" });
  }
});

app.post("/admin/blog/drafts/:id/publish", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE blog_drafts SET status = 'published', publish_at = COALESCE(publish_at, NOW()), updated_at = NOW() WHERE id = $1 AND status IN ('draft', 'scheduled', 'published') RETURNING id, status",
      [req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Draft not found" });
    res.json({ draft: result.rows[0] });
  } catch (error) {
    console.error("Failed to publish blog draft", error.message || error);
    res.status(500).json({ error: "Failed to publish blog draft" });
  }
});

app.delete("/admin/blog/drafts/:id", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM blog_drafts WHERE id = $1 RETURNING id", [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: "Draft not found" });
    res.json({ deleted: true, id: result.rows[0].id });
  } catch (error) {
    console.error("Failed to delete blog draft", error.message || error);
    res.status(500).json({ error: "Failed to delete blog draft" });
  }
});

app.get("/admin/settings/pricing", verifySuperAdmin, async (req, res) => {
  try {
    const settingsRes = await pool.query('SELECT * FROM pricing_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {
      enable_global_minimum_pricing: false,
      default_currency: 'INR',
      exchange_rate: null,
      auto_update_exchange_rate: false,
      prevent_pricing_below_minimum: false,
      automatically_increase_lower_priced_assets: false,
      display_warning_during_contributor_upload: false,
      allow_admins_bypass_minimum_pricing: false,
      inr_amount: 0,
      usd_amount: 0,
      eur_amount: 0,
      minimum_price_inr: 0,
      minimum_price_usd: 0,
      custom_currency_rows: [],
      tax_settings: []
    };
    if (settings.custom_currency_rows && typeof settings.custom_currency_rows === 'string') {
      try { settings.custom_currency_rows = JSON.parse(settings.custom_currency_rows); } catch(e) { settings.custom_currency_rows = []; }
    }
    if (settings.tax_settings && typeof settings.tax_settings === 'string') {
      try { settings.tax_settings = JSON.parse(settings.tax_settings); } catch(e) { settings.tax_settings = []; }
    }
    
    // Fetch live exchange rates
    let liveRates = {};
    try {
      const response = await axios.get('https://api.exchangerate-api.com/v4/latest/INR', { timeout: 10000 });
      liveRates = response.data?.rates || {};
      console.log('✅ Live rates fetched for GET /admin/settings/pricing:', Object.keys(liveRates).slice(0, 5));
    } catch (err) {
      console.error('❌ Failed to fetch live rates for pricing:', err.message);
    }
    
    res.json({ ...settings, liveRates });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load pricing settings' });
  }
});

app.get("/admin/settings/contributor-commission", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT percentage FROM contributor_commission_settings WHERE id = 1"
    );
    const percentage = Number(result.rows[0]?.percentage ?? 0);
    res.json({ percentage });
  } catch (err) {
    console.error("Failed to load contributor commission settings", err);
    res.status(500).json({ error: "Failed to load contributor commission settings" });
  }
});

app.post("/admin/settings/contributor-commission", verifyAdmin, async (req, res) => {
  try {
    const requestedPercentage = Number(req.body?.percentage);

    if (!Number.isFinite(requestedPercentage) || requestedPercentage < 0 || requestedPercentage > 100) {
      return res.status(400).json({ error: "Please enter a valid percentage between 0 and 100." });
    }

    const result = await pool.query(
      `INSERT INTO contributor_commission_settings (id, percentage, updated_at)
       VALUES (1, $1, now())
       ON CONFLICT (id) DO UPDATE SET percentage = EXCLUDED.percentage, updated_at = now()
       RETURNING percentage`,
      [requestedPercentage]
    );
    const percentage = Number(result.rows[0].percentage);
    res.json({ percentage });
  } catch (err) {
    console.error("Failed to save contributor commission settings", err);
    res.status(500).json({ error: "Unable to save contributor commission." });
  }
});

app.post("/admin/settings/pricing", verifySuperAdmin, async (req, res) => {
  try {
    const {
      enable_global_minimum_pricing,
      default_currency,
      exchange_rate,
      auto_update_exchange_rate,
      prevent_pricing_below_minimum,
      automatically_increase_lower_priced_assets,
      display_warning_during_contributor_upload,
      allow_admins_bypass_minimum_pricing,
      minimum_price_inr,
      minimum_price_usd,
      inr_amount,
      usd_amount,
      eur_amount,
      custom_currency_rows,
      tax_settings
    } = req.body;

    const customRowsJson = JSON.stringify(Array.isArray(custom_currency_rows) ? custom_currency_rows : []);
    const taxSettingsJson = JSON.stringify(Array.isArray(tax_settings) ? tax_settings : []);

    const inserted = await pool.query(
      `INSERT INTO pricing_settings(
        enable_global_minimum_pricing,
        default_currency,
        exchange_rate,
        auto_update_exchange_rate,
        prevent_pricing_below_minimum,
        automatically_increase_lower_priced_assets,
        display_warning_during_contributor_upload,
        allow_admins_bypass_minimum_pricing,
        minimum_price_inr,
        minimum_price_usd,
        inr_amount,
        usd_amount,
        eur_amount,
        custom_currency_rows,
        tax_settings,
        updated_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now()) RETURNING *`,
      [
        !!enable_global_minimum_pricing,
        default_currency || 'INR',
        exchange_rate || null,
        !!auto_update_exchange_rate,
        !!prevent_pricing_below_minimum,
        !!automatically_increase_lower_priced_assets,
        !!display_warning_during_contributor_upload,
        !!allow_admins_bypass_minimum_pricing,
        Number(minimum_price_inr) || 0,
        Number(minimum_price_usd) || 0,
        Number(inr_amount) || 0,
        Number(usd_amount) || 0,
        Number(eur_amount) || 0,
        customRowsJson,
        taxSettingsJson
      ]
    );

    // Fetch live exchange rates to include in response
    let liveRates = {};
    try {
      const response = await axios.get('https://api.exchangerate-api.com/v4/latest/INR', { timeout: 10000 });
      liveRates = response.data?.rates || {};
      console.log('✅ Live rates fetched for POST /admin/settings/pricing:', Object.keys(liveRates).slice(0, 5));
    } catch (err) {
      console.error('❌ Failed to fetch live rates after save:', err.message);
    }

    res.json({ ...inserted.rows[0], liveRates });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save pricing settings' });
  }
});

app.get("/admin/settings/credit-price", verifySuperAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT credit_prices FROM credit_price_settings ORDER BY id DESC LIMIT 1');
    res.json({ credit_prices: result.rows[0]?.credit_prices || { 100: 100, 200: 200, 500: 500, 1000: 1000 } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load credit price' });
  }
});

app.post("/admin/settings/credit-price", verifySuperAdmin, async (req, res) => {
  try {
    const creditPrices = req.body?.credit_prices;
    const creditAmounts = [100, 200, 500, 1000];
    if (!creditPrices || typeof creditPrices !== 'object' || creditAmounts.some((amount) => !Number.isFinite(Number(creditPrices[amount])) || Number(creditPrices[amount]) <= 0)) {
      return res.status(400).json({ error: 'Each credit price must be greater than zero' });
    }

    const result = await pool.query(
      'INSERT INTO credit_price_settings (price_inr, credit_prices, updated_at) VALUES ($1, $2, now()) RETURNING credit_prices',
      [Number(creditPrices[100]), JSON.stringify(Object.fromEntries(creditAmounts.map((amount) => [amount, Number(creditPrices[amount])]))) ]
    );
    res.json({ credit_prices: result.rows[0].credit_prices });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save credit price' });
  }
});

// Manual currency update endpoint (for admins to trigger update on-demand)
app.post("/admin/settings/currency-update", verifySuperAdmin, async (req, res) => {
  try {
    const { updateCurrencyRates } = require('./currency/currencyScheduler');
    console.log('Currency update triggered manually');
    const result = await updateCurrencyRates(pool, { force: true });
    
    if (result) {
      console.log('Currency update successful:', result);
      res.json({ success: true, message: 'Currency rates updated successfully', data: result });
    } else {
      console.log('Currency update failed - no result');
      res.status(400).json({ success: false, message: 'Failed to fetch or update exchange rates' });
    }
  } catch (err) {
    console.error('Manual currency update error:', err);
    res.status(500).json({ error: 'Failed to update currency rates', details: err.message });
  }
});

// Get live exchange rates endpoint (for admin panel conversion display)
app.get("/admin/settings/live-rates", verifySuperAdmin, async (req, res) => {
  try {
    const axios = require('axios');
    const response = await axios.get('https://api.exchangerate-api.com/v4/latest/INR', { timeout: 10000 });
    const rates = response.data?.rates || {};
    res.json({ success: true, rates });
  } catch (err) {
    console.error('Failed to fetch live exchange rates:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch live exchange rates' });
  }
});

// Public endpoint for credit package pricing
app.get("/settings/credit-price", async (req, res) => {
  try {
    const result = await pool.query('SELECT credit_prices FROM credit_price_settings ORDER BY id DESC LIMIT 1');
    res.json({ credit_prices: result.rows[0]?.credit_prices || { 100: 100, 200: 200, 500: 500, 1000: 1000 } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load credit prices' });
  }
});

// Public endpoint for pricing settings (for cart and pricing display)
app.get("/settings/pricing", async (req, res) => {
  try {
    const settingsRes = await pool.query('SELECT * FROM pricing_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {
      enable_global_minimum_pricing: false,
      default_currency: 'INR',
      exchange_rate: null,
      auto_update_exchange_rate: false,
      prevent_pricing_below_minimum: false,
      automatically_increase_lower_priced_assets: false,
      display_warning_during_contributor_upload: false,
      allow_admins_bypass_minimum_pricing: false,
      inr_amount: 0,
      usd_amount: 0,
      eur_amount: 0,
      minimum_price_inr: 0,
      minimum_price_usd: 0,
      custom_currency_rows: [],
      tax_settings: []
    };
    if (settings.custom_currency_rows && typeof settings.custom_currency_rows === 'string') {
      try { settings.custom_currency_rows = JSON.parse(settings.custom_currency_rows); } catch(e) { settings.custom_currency_rows = []; }
    }
    if (settings.tax_settings && typeof settings.tax_settings === 'string') {
      try { settings.tax_settings = JSON.parse(settings.tax_settings); } catch(e) { settings.tax_settings = []; }
    }
    res.json(settings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load pricing settings' });
  }
});

app.get("/admin/settings/free-assets", verifySuperAdmin, async (req, res) => {
  try {
    const settingsRes = await pool.query('SELECT * FROM free_asset_settings ORDER BY id DESC LIMIT 1');
    const settings = settingsRes.rows[0] || {
      enable_free_assets: false,
      max_free_assets_allowed: null,
      max_free_downloads_per_user: null,
      daily_free_download_limit: null,
      monthly_free_download_limit: null,
      allow_guests_to_download_free_assets: false,
      require_login_for_free_assets: false,
      require_email_verification: false,
      free_asset_source: 'admin_only',
      allow_contributors_to_request_free_status: false,
      automatically_feature_selected_free_assets: false,
      free_asset_duration: 'permanent',
      free_asset_start_date: null,
      free_asset_end_date: null,
      show_free_badge: false,
      show_free_collection: false,
      highlight_on_homepage: false,
      highlight_in_search: false,
      highlight_in_categories: false,
      track_free_downloads: false,
      track_most_downloaded_free_assets: false,
      track_top_free_contributors: false,
      track_free_conversion_rate: false
    };
    res.json(settings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load free asset settings' });
  }
});

app.post("/admin/settings/free-assets", verifySuperAdmin, async (req, res) => {
  try {
    const payload = {
      enable_free_assets: !!req.body.enable_free_assets,
      max_free_assets_allowed: req.body.max_free_assets_allowed || null,
      max_free_downloads_per_user: req.body.max_free_downloads_per_user || null,
      daily_free_download_limit: req.body.daily_free_download_limit || null,
      monthly_free_download_limit: req.body.monthly_free_download_limit || null,
      allow_guests_to_download_free_assets: !!req.body.allow_guests_to_download_free_assets,
      require_login_for_free_assets: !!req.body.require_login_for_free_assets,
      require_email_verification: !!req.body.require_email_verification,
      free_asset_source: req.body.free_asset_source || 'admin_only',
      allow_contributors_to_request_free_status: !!req.body.allow_contributors_to_request_free_status,
      automatically_feature_selected_free_assets: !!req.body.automatically_feature_selected_free_assets,
      free_asset_duration: req.body.free_asset_duration || 'permanent',
      free_asset_start_date: req.body.free_asset_start_date || null,
      free_asset_end_date: req.body.free_asset_end_date || null,
      show_free_badge: !!req.body.show_free_badge,
      show_free_collection: !!req.body.show_free_collection,
      highlight_on_homepage: !!req.body.highlight_on_homepage,
      highlight_in_search: !!req.body.highlight_in_search,
      highlight_in_categories: !!req.body.highlight_in_categories,
      track_free_downloads: !!req.body.track_free_downloads,
      track_most_downloaded_free_assets: !!req.body.track_most_downloaded_free_assets,
      track_top_free_contributors: !!req.body.track_top_free_contributors,
      track_free_conversion_rate: !!req.body.track_free_conversion_rate
    };

    const inserted = await pool.query(
      `INSERT INTO free_asset_settings(
        enable_free_assets,
        max_free_assets_allowed,
        max_free_downloads_per_user,
        daily_free_download_limit,
        monthly_free_download_limit,
        allow_guests_to_download_free_assets,
        require_login_for_free_assets,
        require_email_verification,
        free_asset_source,
        allow_contributors_to_request_free_status,
        automatically_feature_selected_free_assets,
        free_asset_duration,
        free_asset_start_date,
        free_asset_end_date,
        show_free_badge,
        show_free_collection,
        highlight_on_homepage,
        highlight_in_search,
        highlight_in_categories,
        track_free_downloads,
        track_most_downloaded_free_assets,
        track_top_free_contributors,
        track_free_conversion_rate,
        updated_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24, now()) RETURNING *`,
      [
        payload.enable_free_assets,
        payload.max_free_assets_allowed,
        payload.max_free_downloads_per_user,
        payload.daily_free_download_limit,
        payload.monthly_free_download_limit,
        payload.allow_guests_to_download_free_assets,
        payload.require_login_for_free_assets,
        payload.require_email_verification,
        payload.free_asset_source,
        payload.allow_contributors_to_request_free_status,
        payload.automatically_feature_selected_free_assets,
        payload.free_asset_duration,
        payload.free_asset_start_date,
        payload.free_asset_end_date,
        payload.show_free_badge,
        payload.show_free_collection,
        payload.highlight_on_homepage,
        payload.highlight_in_search,
        payload.highlight_in_categories,
        payload.track_free_downloads,
        payload.track_most_downloaded_free_assets,
        payload.track_top_free_contributors,
        payload.track_free_conversion_rate
      ]
    );

    res.json(inserted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save free asset settings' });
  }
});

app.get("/subscription-plans", async (req, res) => {
  try {
    const plans = await pool.query(
      `SELECT id, name, short_description, badge, color, active, recommended, pricing, download_limits, plan_settings
       FROM subscription_plans
       WHERE active = TRUE
         AND (
           plan_settings->>'duration' IS DISTINCT FROM 'limited'
           OR (
             (plan_settings->>'start_date' IS NULL OR (plan_settings->>'start_date')::date <= CURRENT_DATE)
             AND (plan_settings->>'end_date' IS NULL OR (plan_settings->>'end_date')::date >= CURRENT_DATE)
           )
         )
       ORDER BY active DESC, display_order ASC, id ASC`
    );
    res.json(plans.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load subscription plans' });
  }
});

function getCouponRestrictedUserId(coupon) {
  const metadata = typeof coupon?.metadata === "string"
    ? JSON.parse(coupon.metadata)
    : coupon?.metadata;
  const restrictedUserId = metadata?.restricted_user_id;
  return restrictedUserId === undefined || restrictedUserId === null ? null : String(restrictedUserId);
}

function getCouponDeliveryEmail(coupon) {
  const metadata = typeof coupon?.metadata === "string"
    ? JSON.parse(coupon.metadata)
    : coupon?.metadata;
  return String(metadata?.delivery_email || "").trim().toLowerCase();
}

async function isCouponAssignedToUser(coupon, userId) {
  if (String(coupon?.coupon_type || "").toLowerCase() !== "auto") return true;

  const restrictedUserId = getCouponRestrictedUserId(coupon);
  if (restrictedUserId) return restrictedUserId === String(userId);

  const deliveryEmail = getCouponDeliveryEmail(coupon);
  if (!deliveryEmail) return true;

  const userResult = await pool.query("SELECT email FROM users WHERE id = $1", [userId]);
  return String(userResult.rows[0]?.email || "").trim().toLowerCase() === deliveryEmail;
}

function countDistinctCouponAssets(items) {
  return new Set(
    (Array.isArray(items) ? items : [])
      .filter((item) => !item?.creditPackage && !item?.subscription && item?.id != null)
      .map((item) => String(item.id))
  ).size;
}

function getFlashSaleRequiredAssetCount(discountRule) {
  const rule = String(discountRule || "").toUpperCase();
  if (rule === "BOGO") return 2;
  if (rule === "BOG2") return 3;
  if (rule === "BOG3") return 4;
  if (rule === "BOG5") return 6;
  return 0;
}

function getFlashSaleMetadata(flashSale) {
  if (typeof flashSale?.metadata === "string") {
    try {
      return JSON.parse(flashSale.metadata);
    } catch (error) {
      console.error("Invalid Flash Sale metadata", error);
      return {};
    }
  }
  return flashSale?.metadata && typeof flashSale.metadata === "object" ? flashSale.metadata : {};
}

async function getAvailableFirstOrderCoupon(userId) {
  const customerResult = await pool.query(
    "SELECT id FROM users WHERE id = $1 AND LOWER(BTRIM(COALESCE(role, ''))) = 'customer' AND LOWER(BTRIM(COALESCE(status, ''))) = 'active'",
    [userId]
  );
  if (!customerResult.rows.length) return null;

  const orderHistory = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM orders
       WHERE customer_id = $1
           AND LOWER(COALESCE(order_status, '')) NOT IN ('cancelled', 'canceled', 'failed', 'refunded')
           AND LOWER(COALESCE(payment_status, '')) NOT IN ('cancelled', 'canceled', 'failed', 'refunded')
     ) OR EXISTS (
       SELECT 1
       FROM coupon_redemptions redemption
       JOIN coupon_codes coupon ON coupon.id = redemption.coupon_id
       WHERE redemption.user_id = $1
         AND LOWER(COALESCE(coupon.coupon_type, '')) = 'first_order'
     ) AS has_previous_order`,
    [userId]
  );
  if (orderHistory.rows[0]?.has_previous_order) return null;

  const couponResult = await pool.query(
    `SELECT id, name, code, coupon_type, discount_type, discount_value, start_at, end_at
     FROM coupon_codes
     WHERE LOWER(BTRIM(COALESCE(coupon_type, ''))) = 'first_order'
       AND LOWER(BTRIM(COALESCE(status, ''))) = 'active'
       AND (start_at IS NULL OR start_at <= CURRENT_DATE)
       AND (end_at IS NULL OR end_at >= CURRENT_DATE)
       AND (
         COALESCE(usage_limit, 0) <= 0
         OR (SELECT COUNT(*) FROM coupon_redemptions WHERE coupon_id = coupon_codes.id) < usage_limit
       )
     ORDER BY start_at DESC NULLS LAST, created_at DESC, id DESC
     LIMIT 1`
  );
  return couponResult.rows[0] || null;
}

app.post("/checkout/subscribe", (req, res, next) => authenticateToken(req, res, next), async (req, res) => {
  try {
    const { planId, duration, currency: requestedCurrency, paymentMethod, billing = {}, couponCode = '' } = req.body || {};
    const planResult = await pool.query(`SELECT * FROM subscription_plans WHERE id = $1 AND active = TRUE`, [planId]);
    const plan = planResult.rows[0];
    if (!plan) return res.status(404).json({ error: "Subscription plan not found or inactive" });

    const baseCurrency = String(plan.pricing?.currency || "USD").toUpperCase();
    const currency = String(requestedCurrency || baseCurrency).trim().toUpperCase();
    const prices = plan.pricing?.currency_prices?.[currency] || (currency === baseCurrency ? (plan.pricing?.prices || {}) : null);
    if (!prices) return res.status(400).json({ error: `Currency ${currency} is not available for this plan` });
    const originalAmount = Number(prices[duration] ?? 0);
    let amount = originalAmount;
    let coupon = null;
    if (couponCode) {
      const couponResult = await pool.query(`SELECT * FROM coupon_codes WHERE LOWER(code) = LOWER($1) LIMIT 1`, [String(couponCode).trim()]);
      coupon = couponResult.rows[0] || null;
      if (!coupon || String(coupon.status || '').toLowerCase() !== 'active') return res.status(400).json({ error: "Coupon is not active or could not be found" });
      if (String(coupon.coupon_type || '').toLowerCase() === 'first_order') {
        return res.status(400).json({ error: "First Order coupons can only be used for asset purchases." });
      }
      if (!(await isCouponAssignedToUser(coupon, req.user.id))) {
        return res.status(400).json({ error: "This coupon was issued to a different customer" });
      }
      if (coupon.discount_type === 'percentage') amount = Math.max(0, amount - (amount * Number(coupon.discount_value || 0) / 100));
      if (coupon.discount_type === 'flat') amount = Math.max(0, amount - Number(coupon.discount_value || 0));
    }
    const downloadLimit = Number(plan.download_limits?.downloads ?? 0);
    const planSettings = plan.plan_settings || {};
    const subscriptionStart = duration === "limited" ? planSettings.start_date : getZonedDateKey(new Date(), 'Asia/Kolkata');
    const subscriptionEnd = duration === "limited"
      ? planSettings.end_date
      : getZonedDateKey(new Date(Date.now() + ({ monthly: 30, "3_months": 90, "6_months": 180, "1_year": 365, yearly: 365 }[duration] || 30) * 86400000), 'Asia/Kolkata');
    if (duration === "limited" && (!subscriptionStart || !subscriptionEnd || new Date(subscriptionEnd) < new Date(subscriptionStart) || new Date() < new Date(subscriptionStart) || new Date() > new Date(`${subscriptionEnd}T23:59:59`))) {
      return res.status(400).json({ error: "This limited-time plan is not currently available" });
    }
    const configuredMethods = getPaymentSettings().enabledGateways || [];
    const normalizedMethod = String(paymentMethod || "").trim();
    const isCreditsPayment = normalizedMethod.toLowerCase() === "gfx's credits";
    if (amount > 0 && !isCreditsPayment && !configuredMethods.includes(normalizedMethod)) {
      return res.status(400).json({ error: "Selected payment gateway is not currently enabled" });
    }

    const userResult = await pool.query(`SELECT id, username, email, full_name, credits FROM users WHERE id = $1`, [req.user.id]);
    const user = userResult.rows[0];
    if (!user) return res.status(404).json({ error: "User not found" });
    const creditsRequired = Math.max(0, Math.ceil(amount));
    if (isCreditsPayment && Number(user.credits || 0) < creditsRequired) return res.status(400).json({ error: "Insufficient credits" });

    const gateway = isCreditsPayment ? normalizedMethod : normalizedMethod || "free";
    const dbClient = await pool.connect();
    try {
      await dbClient.query("BEGIN");
      const orderNumber = await getSubscriptionOrderNumber(dbClient);
      const invoiceNumber = await getSubscriptionInvoiceNumber(dbClient);
      const transactionId = `GFXSUB${(await getNextTransactionId(dbClient)).slice(3)}`;
      if (isCreditsPayment && creditsRequired > 0) {
        await dbClient.query(`UPDATE users SET credits = credits - $1 WHERE id = $2`, [creditsRequired, req.user.id]);
      }
      const orderResult = await dbClient.query(
        `INSERT INTO orders (order_number, invoice_number, customer_id, customer_name, customer_country, customer_city, customer_state, customer_phone, order_type, currency, subtotal, total_amount, payment_gateway, payment_method, transaction_id, payment_status, order_status, download_status, assets_count, downloads_count, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'subscription',$9,$10,$10,$11,$12,$13,'pending','pending',0,0,NOW(),NOW()) RETURNING id`,
        [orderNumber, invoiceNumber, req.user.id, billing.fullName || user.full_name || user.username, billing.country || null, billing.city || null, billing.state || billing.province || null, billing.phone || null, currency, amount, gateway, normalizedMethod || "free", transactionId, amount === 0 || isCreditsPayment ? "paid" : "pending"]
      );
      const orderId = orderResult.rows[0].id;
      await dbClient.query(`INSERT INTO payments (order_id, amount, currency, gateway, transaction_id, status, response, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())`, [orderId, amount, currency, gateway, transactionId, amount === 0 || isCreditsPayment ? "paid" : "pending", JSON.stringify({ planId, duration, paymentMethod: normalizedMethod, currency, couponCode: coupon?.code || null, originalAmount })]);
      await dbClient.query(`INSERT INTO invoices (order_id, invoice_number, customer_id, amount, currency, status, issued_at) VALUES ($1,$2,$3,$4,$5,'issued',NOW())`, [orderId, invoiceNumber, req.user.id, amount, currency]);
      await dbClient.query(`INSERT INTO custom_subscriptions (customer_id, customer_name, customer_email, base_plan, custom_duration, custom_start_date, custom_end_date, custom_pricing, custom_permissions, status, activity_log, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,NOW(),NOW())`, [req.user.id, billing.fullName || user.full_name || user.username, billing.email || user.email, plan.name, duration, subscriptionStart, subscriptionEnd, JSON.stringify({ amount, currency, planId, orderId, orderNumber, invoiceNumber, transactionId }), JSON.stringify({ download_limit: downloadLimit, downloads_used: 0 }), JSON.stringify([{ event: "subscription_purchased", orderId }])]);
      const admins = await dbClient.query(`SELECT username FROM users WHERE role = 'admin' AND status <> 'blocked'`);
      const purchaseMessage = `Subscription purchase pending approval: ${plan.name} (${orderNumber}).`;
      await dbClient.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [user.username, purchaseMessage]);
      for (const admin of admins.rows) await dbClient.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [admin.username, `New subscription purchase requires approval: ${user.username || user.email} purchased ${plan.name} (${orderNumber}).`]);
      if (coupon) await dbClient.query(`INSERT INTO coupon_redemptions (coupon_id, user_id, amount, redeemed_at, metadata) VALUES ($1,$2,$3,NOW(),$4)`, [coupon.id, req.user.id, Number((originalAmount - amount).toFixed(2)), JSON.stringify({ orderId, subscription: true })]);
      await dbClient.query("COMMIT");
      return res.json({ success: true, orderId, orderNumber });
    } catch (transactionError) {
      await dbClient.query("ROLLBACK");
      throw transactionError;
    } finally {
      dbClient.release();
    }
  } catch (err) {
    console.error("Failed to purchase subscription", err);
    try {
      const userResult = await pool.query(`SELECT username FROM users WHERE id = $1`, [req.user?.id]);
      const admins = await pool.query(`SELECT username FROM users WHERE role = 'admin' AND status <> 'blocked'`);
      const failureMessage = `Subscription purchase failed${req.body?.planId ? ` for plan ${req.body.planId}` : ''}.`;
      if (userResult.rows[0]?.username) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [userResult.rows[0].username, failureMessage]);
      for (const admin of admins.rows) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [admin.username, `Subscription purchase failed for user ${userResult.rows[0]?.username || req.user?.id || 'unknown'}.`]);
    } catch (notificationError) { console.error('Failed to notify subscription purchase failure', notificationError); }
    res.status(500).json({ error: "Failed to purchase subscription" });
  }
});

app.get("/admin/subscription-plans", verifySuperAdmin, async (req, res) => {
  try {
    const plans = await pool.query(
      `SELECT * FROM subscription_plans ORDER BY display_order ASC, id ASC`
    );
    res.json(plans.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load subscription plans' });
  }
});

app.post("/admin/subscription-plans", verifySuperAdmin, async (req, res) => {
  try {
    const {
      id,
      name,
      short_description,
      icon,
      badge,
      color,
      display_order,
      active,
      recommended,
      pricing,
      download_limits,
      licenses,
      asset_access,
      member_benefits,
      limitations,
      plan_settings
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Plan name is required' });
    }

    if (id) {
      const updated = await pool.query(
        `UPDATE subscription_plans SET
          name = $1,
          short_description = $2,
          icon = $3,
          badge = $4,
          color = $5,
          display_order = $6,
          active = $7,
          recommended = $8,
          pricing = $9,
          download_limits = $10,
          licenses = $11,
          asset_access = $12,
          member_benefits = $13,
          limitations = $14,
          plan_settings = $15,
          updated_at = now()
        WHERE id = $16
        RETURNING *`,
        [
          name,
          short_description || null,
          icon || null,
          badge || null,
          color || null,
          Number(display_order) || 0,
          active !== false,
          recommended === true,
          pricing || {},
          download_limits || {},
          licenses || [],
          asset_access || [],
          member_benefits || {},
          limitations || {},
          plan_settings || {},
          id
        ]
      );
      return res.json(updated.rows[0]);
    }

    const inserted = await pool.query(
      `INSERT INTO subscription_plans(
          name,
          short_description,
          icon,
          badge,
          color,
          display_order,
          active,
          recommended,
          pricing,
          download_limits,
          licenses,
          asset_access,
          member_benefits,
          limitations,
          plan_settings,
          created_at,
          updated_at
        ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now(), now()) RETURNING *`,
      [
        name,
        short_description || null,
        icon || null,
        badge || null,
        color || null,
        Number(display_order) || 0,
        active !== false,
        recommended === true,
        pricing || {},
        download_limits || {},
        licenses || [],
        asset_access || [],
        member_benefits || {},
        limitations || {},
        plan_settings || {}
      ]
    );

    res.json(inserted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save subscription plan' });
  }
});

app.delete("/admin/subscription-plans/:id", verifySuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await pool.query(
      `DELETE FROM subscription_plans WHERE id = $1 RETURNING *`,
      [id]
    );
    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }
    res.json(deleted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete subscription plan' });
  }
});

app.post("/admin/subscription-plans/:id/duplicate", verifySuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const planRes = await pool.query(`SELECT * FROM subscription_plans WHERE id = $1`, [id]);
    if (planRes.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }
    const plan = planRes.rows[0];
    const inserted = await pool.query(
      `INSERT INTO subscription_plans(
          name,
          short_description,
          icon,
          badge,
          color,
          display_order,
          active,
          recommended,
          pricing,
          download_limits,
          licenses,
          asset_access,
          member_benefits,
          limitations,
          plan_settings,
          created_at,
          updated_at
        ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now(), now()) RETURNING *`,
      [
        `${plan.name} Copy`,
        plan.short_description,
        plan.icon,
        plan.badge,
        plan.color,
        Number(plan.display_order) + 1,
        plan.active,
        plan.recommended,
        plan.pricing,
        plan.download_limits,
        plan.licenses,
        plan.asset_access,
        plan.member_benefits,
        plan.limitations,
        plan.plan_settings
      ]
    );
    res.json(inserted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to duplicate subscription plan' });
  }
});

app.post("/admin/subscription-plans/reorder", verifySuperAdmin, async (req, res) => {
  try {
    const { orders } = req.body;
    if (!Array.isArray(orders)) {
      return res.status(400).json({ error: 'Orders array is required' });
    }
    const updatePromises = orders.map((item) => {
      return pool.query(
        `UPDATE subscription_plans SET display_order = $1 WHERE id = $2`,
        [Number(item.display_order) || 0, item.id]
      );
    });
    await Promise.all(updatePromises);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reorder subscription plans' });
  }
});

app.get("/admin/custom-subscriptions", verifySuperAdmin, async (req, res) => {
  try {
    const subs = await pool.query(`
      SELECT s.*,
        COALESCE(d.used_downloads, 0)::int AS used_downloads,
        CASE
          WHEN (s.custom_permissions->>'download_limit')::numeric IS NULL THEN NULL
          ELSE GREATEST(0, (s.custom_permissions->>'download_limit')::int - COALESCE(d.used_downloads, 0))
        END AS remaining_downloads
      FROM custom_subscriptions s
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads
        FROM downloads dl
        WHERE dl.user_id = s.customer_id
          AND dl.subscription_id = s.id
          AND (s.custom_start_date IS NULL OR dl.downloaded_at >= s.custom_start_date)
          AND (s.custom_end_date IS NULL OR dl.downloaded_at < s.custom_end_date + INTERVAL '1 day')
      ) d ON TRUE
      ORDER BY s.created_at DESC
    `);
    res.json(subs.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load custom subscriptions' });
  }
});

app.post("/custom-subscriptions/otp/send", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const fullName = String(req.body?.name || "User").trim() || "User";
    if (!email) return res.status(400).json({ error: "Email is required." });
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const validMinutes = Number(getOtpSettings().valid_minutes || 10);
    await pool.query("DELETE FROM custom_subscription_otps WHERE email = $1 OR expires_at < now()", [email]);
    const inserted = await pool.query(
      `INSERT INTO custom_subscription_otps(email, otp_hash, expires_at)
       VALUES($1, $2, now() + ($3 * INTERVAL '1 minute')) RETURNING id`,
      [email, hashCustomSubscriptionOtp(otpCode), validMinutes]
    );
    try {
      await sendCustomSubscriptionOtpEmail(email, otpCode, fullName);
    } catch (mailError) {
      await pool.query("DELETE FROM custom_subscription_otps WHERE id = $1", [inserted.rows[0].id]);
      console.error("Failed to send custom subscription OTP", mailError);
      return res.status(502).json({ error: "Unable to send the verification email. Please check the email settings and try again." });
    }
    return res.json({ success: true, message: "Verification code sent." });
  } catch (err) {
    console.error("Failed to create custom subscription OTP", err);
    return res.status(500).json({ error: "Unable to send verification code." });
  }
});

app.post("/custom-subscriptions/otp/verify", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    if (!email || !code) return res.status(400).json({ error: "Email and verification code are required." });
    const result = await pool.query(
      `SELECT * FROM custom_subscription_otps
       WHERE email = $1 AND verified_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`,
      [email]
    );
    const otp = result.rows[0];
    if (!otp) return res.status(400).json({ error: "That code has expired. Please request a new one." });
    if (otp.attempts >= 5) return res.status(429).json({ error: "Too many attempts. Please request a new code." });
    if (hashCustomSubscriptionOtp(code) !== otp.otp_hash) {
      await pool.query("UPDATE custom_subscription_otps SET attempts = attempts + 1 WHERE id = $1", [otp.id]);
      return res.status(400).json({ error: "Invalid verification code." });
    }
    const verificationToken = crypto.randomBytes(32).toString("hex");
    await pool.query("UPDATE custom_subscription_otps SET verified_at = now(), verification_token_hash = $1 WHERE id = $2", [hashCustomSubscriptionOtp(verificationToken), otp.id]);
    return res.json({ success: true, verification_token: verificationToken });
  } catch (err) {
    console.error("Failed to verify custom subscription OTP", err);
    return res.status(500).json({ error: "Unable to verify the code." });
  }
});

app.post("/custom-subscriptions", async (req, res) => {
  try {
    const {
      customer_id,
      customer_name,
      customer_email,
      customer_phone,
      base_plan,
      custom_duration,
      custom_start_date,
      custom_end_date,
      custom_pricing,
      custom_permissions,
      status,
      admin_notes,
      activity_log,
      verification_token
    } = req.body || {};

    if (!customer_email || !String(customer_email).trim()) {
      return res.status(400).json({ error: "Customer email is required." });
    }
    if (!verification_token) {
      return res.status(403).json({ error: "Please verify your email before submitting the request." });
    }
    const verification = await pool.query(
      `SELECT id FROM custom_subscription_otps
       WHERE email = $1 AND verification_token_hash = $2 AND verified_at IS NOT NULL
       ORDER BY verified_at DESC LIMIT 1`,
      [String(customer_email).trim().toLowerCase(), hashCustomSubscriptionOtp(verification_token)]
    );
    if (!verification.rows[0]) return res.status(403).json({ error: "Email verification expired. Please verify again." });

    const inserted = await pool.query(
      `INSERT INTO custom_subscriptions(
        customer_id,
        customer_name,
        customer_email,
        base_plan,
        custom_duration,
        custom_start_date,
        custom_end_date,
        custom_pricing,
        custom_permissions,
        status,
        admin_notes,
        activity_log,
        created_at,
        updated_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now(), now()) RETURNING *`,
      [
        customer_id || null,
        customer_name || null,
        String(customer_email).trim(),
        base_plan || "Custom Subscription",
        custom_duration || null,
        custom_start_date || null,
        custom_end_date || null,
        JSON.stringify(custom_pricing || {
          requested_by: "pricing_page",
          mobile_number: customer_phone || null
        }),
        JSON.stringify(custom_permissions || {}),
        status || "pending",
        JSON.stringify(admin_notes || {}),
        JSON.stringify(activity_log || [])
      ]
    );

    return res.status(201).json(inserted.rows[0]);
  } catch (err) {
    console.error("Failed to create custom subscription request", err);
    return res.status(500).json({ error: "Failed to submit custom subscription request." });
  }
});

app.get("/admin/custom-subscriptions/:id", verifySuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sub = await pool.query(`SELECT * FROM custom_subscriptions WHERE id = $1`, [id]);
    if (sub.rows.length === 0) {
      return res.status(404).json({ error: 'Custom subscription not found' });
    }
    res.json(sub.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load custom subscription' });
  }
});

app.get("/admin/custom-subscriptions/:id/details", verifySuperAdmin, async (req, res) => {
  try {
    const subscriptionResult = await pool.query(`SELECT * FROM custom_subscriptions WHERE id = $1`, [req.params.id]);
    const subscription = subscriptionResult.rows[0];
    if (!subscription) return res.status(404).json({ error: 'Subscription not found' });
    const orderId = Number(subscription.activity_log?.[0]?.orderId || 0);
    const orderResult = await pool.query(
      `SELECT o.*, u.username AS customer_username, u.email AS customer_email
       FROM orders o LEFT JOIN users u ON u.id = o.customer_id
       WHERE o.id = $1 OR (o.customer_id = $2 AND o.order_type = 'subscription')
       ORDER BY CASE WHEN o.id = $1 THEN 0 ELSE 1 END, o.created_at DESC LIMIT 1`,
      [orderId || null, subscription.customer_id]
    );
    const order = orderResult.rows[0] || null;
    const payments = order ? (await pool.query(`SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC`, [order.id])).rows : [];
    res.json({ subscription, order, payments });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load subscriber details' });
  }
});

app.post("/admin/custom-subscriptions/:id/approve", verifySuperAdmin, async (req, res) => {
  try {
    const updated = await pool.query(`UPDATE custom_subscriptions SET status = 'active', updated_at = now() WHERE id = $1 RETURNING *`, [req.params.id]);
    const subscription = updated.rows[0];
    if (!subscription) return res.status(404).json({ error: 'Subscription not found' });
    const orderId = Number(subscription.custom_pricing?.orderId || 0);
    if (orderId) await pool.query(`UPDATE orders SET payment_status = 'paid', order_status = 'completed', download_status = 'available', updated_at = now() WHERE id = $1`, [orderId]);
    const admins = await pool.query(`SELECT username FROM users WHERE role = 'admin' AND status <> 'blocked'`);
    const message = `Subscription approved: ${subscription.base_plan}.`;
    if (subscription.customer_id) {
      const user = await pool.query(`SELECT username FROM users WHERE id = $1`, [subscription.customer_id]);
      if (user.rows[0]?.username) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [user.rows[0].username, message]);
    }
    for (const admin of admins.rows) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [admin.username, `Subscription approved for ${subscription.customer_name || subscription.customer_email || subscription.customer_id}: ${subscription.base_plan}.`]);
    res.json(subscription);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed to approve subscription' }); }
});

app.post("/admin/custom-subscriptions/:id/reject", verifySuperAdmin, async (req, res) => {
  try {
    const updated = await pool.query(`UPDATE custom_subscriptions SET status = 'rejected', updated_at = now() WHERE id = $1 RETURNING *`, [req.params.id]);
    const subscription = updated.rows[0];
    if (!subscription) return res.status(404).json({ error: 'Subscription not found' });
    const orderId = Number(subscription.custom_pricing?.orderId || 0);
    if (orderId) await pool.query(`UPDATE orders SET payment_status = 'failed', order_status = 'cancelled', download_status = 'blocked', updated_at = now() WHERE id = $1`, [orderId]);
    const admins = await pool.query(`SELECT username FROM users WHERE role = 'admin' AND status <> 'blocked'`);
    const message = `Subscription rejected: ${subscription.base_plan}.`;
    if (subscription.customer_id) {
      const user = await pool.query(`SELECT username FROM users WHERE id = $1`, [subscription.customer_id]);
      if (user.rows[0]?.username) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [user.rows[0].username, message]);
    }
    for (const admin of admins.rows) await pool.query(`INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`, [admin.username, `Subscription rejected for ${subscription.customer_name || subscription.customer_email || subscription.customer_id}: ${subscription.base_plan}.`]);
    res.json(subscription);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Failed to reject subscription' }); }
});

app.post("/admin/custom-subscriptions/:id/revoke", verifySuperAdmin, async (req, res) => {
  try {
    const revoked = await pool.query(
      `UPDATE custom_subscriptions
       SET status = 'revoked', custom_end_date = CURRENT_DATE, updated_at = now()
       WHERE id = $1 AND status <> 'revoked'
       RETURNING *`,
      [req.params.id]
    );
    if (!revoked.rows[0]) return res.status(404).json({ error: 'Subscription not found' });
    const subscription = revoked.rows[0];
    const customer = subscription.customer_id
      ? (await pool.query('SELECT username FROM users WHERE id = $1', [subscription.customer_id])).rows[0]
      : null;
    const admins = await pool.query("SELECT username FROM users WHERE role = 'admin' AND status <> 'blocked' AND username IS NOT NULL");
    const planName = subscription.base_plan || 'subscription';
    const customerMessage = `Your ${planName} subscription was revoked by an administrator.`;
    if (customer?.username) {
      await pool.query(
        'INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1, $2, FALSE, NOW())',
        [customer.username, customerMessage]
      );
    }
    for (const admin of admins.rows) {
      await pool.query(
        'INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1, $2, FALSE, NOW())',
        [admin.username, `Subscription revoked for ${customer?.username || subscription.customer_email || 'customer'}: ${planName}.`]
      );
    }
    const actor = await pool.query(
      'SELECT username, role FROM users WHERE id = $1',
      [req.user?.id || null]
    );
    await recordBusinessEvent(pool, 'SUBSCRIPTION_CANCELLED', {
      userId: subscription.customer_id,
      userRole: 'customer',
      subscriptionId: subscription.id,
      description: `Subscription revoked: ${planName}`,
      metadata: {
        plan: planName,
        status: 'revoked',
        customer_username: customer?.username || null,
        revoked_by: actor.rows[0]?.username || req.user?.username || "Administrator",
        admin_username: actor.rows[0]?.username || req.user?.username || "Administrator",
        revoked_by_role: actor.rows[0]?.role || req.user?.role || "super_admin"
      }
    });
    res.json(revoked.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to revoke subscription' });
  }
});

app.post("/admin/custom-subscriptions/:id/complete", verifySuperAdmin, async (req, res) => {
  try {
    const completed = await pool.query(
      `UPDATE custom_subscriptions
       SET status = 'completed', completed_at = COALESCE(completed_at, now()), updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [req.params.id]
    );
    if (!completed.rows[0]) return res.status(404).json({ error: 'Subscription not found' });
    res.json(completed.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to complete subscription request' });
  }
});

app.post("/admin/custom-subscriptions/:id/complete", verifySuperAdmin, async (req, res) => {
  try {
    const completed = await pool.query(
      `UPDATE custom_subscriptions
       SET status = 'completed', completed_at = COALESCE(completed_at, now()), updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [req.params.id]
    );
    if (!completed.rows[0]) return res.status(404).json({ error: 'Subscription not found' });
    res.json(completed.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to complete subscription request' });
  }
});

app.post("/admin/custom-subscriptions", verifySuperAdmin, async (req, res) => {
  try {
    const {
      id,
      customer_id,
      customer_name,
      customer_email,
      base_plan,
      custom_duration,
      custom_start_date,
      custom_end_date,
      custom_pricing,
      custom_permissions,
      status,
      admin_notes,
      activity_log
    } = req.body;

    if (id) {
      const updated = await pool.query(
        `UPDATE custom_subscriptions SET
          customer_id = $1,
          customer_name = $2,
          customer_email = $3,
          base_plan = $4,
          custom_duration = $5,
          custom_start_date = $6,
          custom_end_date = $7,
          custom_pricing = $8,
          custom_permissions = $9,
          status = $10,
          admin_notes = $11,
          activity_log = $12,
          updated_at = now()
        WHERE id = $13
        RETURNING *`,
        [
          customer_id || null,
          customer_name || null,
          customer_email || null,
          base_plan || null,
          custom_duration || null,
          custom_start_date || null,
          custom_end_date || null,
          custom_pricing || {},
          custom_permissions || {},
          status || null,
          admin_notes || {},
          activity_log || [],
          id
        ]
      );
      return res.json(updated.rows[0]);
    }

    const inserted = await pool.query(
      `INSERT INTO custom_subscriptions(
        customer_id,
        customer_name,
        customer_email,
        base_plan,
        custom_duration,
        custom_start_date,
        custom_end_date,
        custom_pricing,
        custom_permissions,
        status,
        admin_notes,
        activity_log,
        created_at,
        updated_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now(), now()) RETURNING *`,
      [
        customer_id || null,
        customer_name || null,
        customer_email || null,
        base_plan || null,
        custom_duration || null,
        custom_start_date || null,
        custom_end_date || null,
        custom_pricing || {},
        custom_permissions || {},
        status || null,
        admin_notes || {},
        activity_log || []
      ]
    );
    res.json(inserted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save custom subscription' });
  }
});

app.post("/admin/custom-subscriptions/assign", verifySuperAdmin, async (req, res) => {
  const dbClient = await pool.connect();
  try {
    const { customerId, planId, duration, remarks = "" } = req.body || {};
    const customerResult = await dbClient.query(
      `SELECT id, username, email, full_name FROM users WHERE id = $1 AND role = 'customer' AND status <> 'blocked'`,
      [customerId]
    );
    const customer = customerResult.rows[0];
    if (!customer) return res.status(400).json({ error: "Select a valid customer account" });

    const planResult = await dbClient.query(`SELECT * FROM subscription_plans WHERE id = $1 AND active = TRUE`, [planId]);
    const plan = planResult.rows[0];
    if (!plan) return res.status(400).json({ error: "Select a valid active subscription plan" });

    const prices = plan.pricing?.prices || {};
    const selectedDuration = duration || Object.keys(prices)[0] || plan.plan_settings?.duration || "monthly";
    const amount = Number(prices[selectedDuration] ?? plan.pricing?.amount ?? 0);
    const planSettings = plan.plan_settings || {};
    const startDate = getZonedDateKey(new Date(), 'Asia/Kolkata');
    const durationDays = { monthly: 30, "3_months": 90, "6_months": 180, "1_year": 365, yearly: 365 }[selectedDuration] || 30;
    const endDate = selectedDuration === "limited" && planSettings.end_date
      ? planSettings.end_date
      : getZonedDateKey(new Date(Date.now() + durationDays * 86400000), 'Asia/Kolkata');
    const downloadLimit = Number(plan.download_limits?.downloads ?? 0);

    await dbClient.query("BEGIN");
    const orderNumber = await getSubscriptionOrderNumber(dbClient);
    const invoiceNumber = await getSubscriptionInvoiceNumber(dbClient);
    const transactionId = `GFXSUB${(await getNextTransactionId(dbClient)).slice(3)}`;
    const orderResult = await dbClient.query(
      `INSERT INTO orders (order_number, invoice_number, customer_id, customer_name, order_type, currency, subtotal, total_amount, payment_gateway, payment_method, transaction_id, payment_status, order_status, download_status, assets_count, downloads_count, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'subscription',$5,$6,$6,'subscription','subscription',$7,'paid','completed','available',0,0,NOW(),NOW()) RETURNING id`,
      [orderNumber, invoiceNumber, customer.id, customer.full_name || customer.username, plan.pricing?.currency || "USD", amount, transactionId]
    );
    const orderId = orderResult.rows[0].id;
    await dbClient.query(
      `INSERT INTO payments (order_id, amount, currency, gateway, transaction_id, status, response, created_at) VALUES ($1,$2,$3,'subscription',$4,'paid',$5,NOW())`,
      [orderId, amount, plan.pricing?.currency || "USD", transactionId, JSON.stringify({ source: "admin_assignment", planId, duration: selectedDuration })]
    );
    await dbClient.query(
      `INSERT INTO invoices (order_id, invoice_number, customer_id, amount, currency, status, issued_at) VALUES ($1,$2,$3,$4,$5,'issued',NOW())`,
      [orderId, invoiceNumber, customer.id, amount, plan.pricing?.currency || "USD"]
    );
    const subscriptionResult = await dbClient.query(
      `INSERT INTO custom_subscriptions (customer_id, customer_name, customer_email, base_plan, custom_duration, custom_start_date, custom_end_date, custom_pricing, custom_permissions, status, admin_notes, activity_log, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11,NOW(),NOW()) RETURNING *`,
      [customer.id, customer.full_name || customer.username, customer.email, plan.name, selectedDuration, startDate, endDate, JSON.stringify({ amount, currency: plan.pricing?.currency || "USD", planId, orderId, orderNumber, invoiceNumber, transactionId, assignedByAdmin: true }), JSON.stringify({ download_limit: downloadLimit, downloads_used: 0 }), JSON.stringify({ remarks: String(remarks).trim(), provided_by: "admin" }), JSON.stringify([{ event: "subscription_assigned_by_admin", orderId, remarks: String(remarks).trim() }])]
    );
    await dbClient.query(`UPDATE orders SET subscription_id = $1, admin_remarks = $2 WHERE id = $3`, [subscriptionResult.rows[0].id, String(remarks).trim() || null, orderId]);
    await dbClient.query("COMMIT");
    res.json({ success: true, subscription: subscriptionResult.rows[0], orderId, orderNumber });
  } catch (err) {
    try { await dbClient.query("ROLLBACK"); } catch (rollbackError) { console.error(rollbackError); }
    console.error("Failed to assign subscription", err);
    res.status(500).json({ error: "Failed to assign subscription" });
  } finally {
    dbClient.release();
  }
});

app.delete("/admin/custom-subscriptions/:id", verifySuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await pool.query(
      `DELETE FROM custom_subscriptions WHERE id = $1 RETURNING *`,
      [id]
    );
    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Custom subscription not found' });
    }
    res.json(deleted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete custom subscription' });
  }
});

  // WhatsApp settings persisted server-side (non-sensitive fields)
  const getWhatsappSettings = () => {
    try {
      const dir = path.join(__dirname, 'uploads', 'whatsapp');
      const file = path.join(dir, 'settings.json');
      if (!fs.existsSync(file)) return {};
      return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch (err) {
      console.error('Failed to read whatsapp settings', err);
      return {};
    }
  };

  const saveWhatsappSettings = (next) => {
    try {
      const dir = path.join(__dirname, 'uploads', 'whatsapp');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'settings.json');
      fs.writeFileSync(file, JSON.stringify(next, null, 2));
      return true;
    } catch (err) {
      console.error('Failed to save whatsapp settings', err);
      return false;
    }
  };

  app.get('/admin/whatsapp/settings', verifyAdmin, async (req, res) => {
    const settings = getWhatsappSettings();
    res.json(settings);
  });

  app.post('/admin/whatsapp/settings', verifyAdmin, async (req, res) => {
    try {
      const { enabled, greeting, away, businessHours } = req.body || {};
      const next = {
        enabled: !!enabled,
        greeting: greeting || '',
        away: away || '',
        businessHours: businessHours || ''
      };
      const ok = saveWhatsappSettings(next);
      if (!ok) return res.status(500).json({ error: 'Failed to save settings' });
      res.json(next);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  });

const DEFAULT_CATEGORY_NAMES = [
  "Images",
  "Vector/illustrations",
  "PSD",
  "Videos",
  "Templates"
];

const getCategoriesList = async () => {
  try {
    const existing = await pool.query(`
      SELECT id, name
      FROM categories
      ORDER BY name
    `);

    if (existing.rows.length > 0) {
      return existing.rows;
    }

    const inserted = [];

    for (const categoryName of DEFAULT_CATEGORY_NAMES) {
      const created = await pool.query(
        `
        INSERT INTO categories (name)
        VALUES ($1)
        ON CONFLICT (name) DO NOTHING
        RETURNING id, name
        `,
        [categoryName]
      );

      if (created.rows[0]) {
        inserted.push(created.rows[0]);
      }
    }

    return inserted;
  } catch (err) {
    console.error("Failed to load categories", err.message || err);
    return [];
  }
};

const getCollectionsList = async () => {
  try {
    const existing = await pool.query(`
      SELECT id, name
      FROM collections
      ORDER BY name
    `);

    if (existing.rows.length === 0) {
      const imageCollections = await pool.query(`
        SELECT DISTINCT TRIM(collection) AS name
        FROM images
        WHERE TRIM(COALESCE(collection, '')) <> ''
        ORDER BY name
      `);

      for (const collection of imageCollections.rows) {
        if (!collection.name) continue;

        await pool.query(
          `
          INSERT INTO collections (name)
          VALUES ($1)
          ON CONFLICT (name) DO NOTHING
          `,
          [collection.name]
        );
      }
    }

    const collections = await pool.query(`
      SELECT
        c.id,
        c.name,
        COUNT(i.id)::int AS asset_count,
        COUNT(i.id) FILTER (
          WHERE LOWER(TRIM(COALESCE(i.status, ''))) IN ('approved', 'published', 'live')
        )::int AS live_asset_count
      FROM collections c
      LEFT JOIN images i
        ON TRIM(COALESCE(i.collection, '')) = TRIM(c.name)
      GROUP BY c.id, c.name
      ORDER BY c.name
    `);

    return collections.rows;
  } catch (err) {
    console.error("Failed to load collections", err.message || err);
    return [];
  }
};

// Ensure credits_history and image metadata columns exist
if (process.env.DISABLE_SERVER_SCHEMA_INITIALIZATION !== 'true') (async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS google_analytics_settings (
        id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        measurement_id TEXT NOT NULL DEFAULT '',
        tag_manager_id TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE google_analytics_settings ADD COLUMN IF NOT EXISTS tag_manager_id TEXT NOT NULL DEFAULT ''`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS credit_price_settings (
        id SERIAL PRIMARY KEY,
        price_inr NUMERIC NOT NULL DEFAULT 1 CHECK (price_inr > 0),
        credit_prices JSONB NOT NULL DEFAULT '{"100":100,"200":200,"500":500,"1000":1000}'::jsonb,
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE credit_price_settings ADD COLUMN IF NOT EXISTS credit_prices JSONB NOT NULL DEFAULT '{"100":100,"200":200,"500":500,"1000":1000}'::jsonb`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS visitor_logs (
        visited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`ALTER TABLE visitor_logs ADD COLUMN IF NOT EXISTS visited_url TEXT`);
    await pool.query(`ALTER TABLE visitor_logs ADD COLUMN IF NOT EXISTS visitor_id UUID`);
    await pool.query(`ALTER TABLE visitor_logs ADD COLUMN IF NOT EXISTS location_country TEXT`);
    await pool.query(`ALTER TABLE visitor_logs ADD COLUMN IF NOT EXISTS location_state TEXT`);
    await pool.query(`ALTER TABLE visitor_logs ADD COLUMN IF NOT EXISTS location_city TEXT`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS credits_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        credits INTEGER NOT NULL,
        payment_method TEXT,
        transaction_id TEXT,
        amount_paid NUMERIC,
        currency TEXT DEFAULT 'INR',
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payout_requests (
        id SERIAL PRIMARY KEY,
        contributor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        requested_credits INTEGER NOT NULL CHECK (requested_credits >= 50),
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        whatsapp TEXT NOT NULL,
        cancelled_check_path TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'submitted',
        admin_note TEXT,
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMPTZ,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_cart_items (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        image_id INTEGER NOT NULL,
        title TEXT,
        filename TEXT,
        collection TEXT,
        category TEXT,
        price NUMERIC NOT NULL,
        currency TEXT DEFAULT 'USD',
        license TEXT DEFAULT 'Standard license',
        free_asset BOOLEAN DEFAULT FALSE,
        contributor_id INTEGER,
        item_type TEXT DEFAULT 'asset',
        credit_amount INTEGER,
        quantity INTEGER DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, image_id, currency)
      );
      
      CREATE INDEX IF NOT EXISTS idx_user_cart_user_id ON user_cart_items(user_id);
    `);
    await pool.query(`ALTER TABLE user_cart_items ADD COLUMN IF NOT EXISTS item_type TEXT DEFAULT 'asset', ADD COLUMN IF NOT EXISTS credit_amount INTEGER`);

    await pool.query(`
      ALTER TABLE images
      ADD COLUMN IF NOT EXISTS description TEXT,
      ADD COLUMN IF NOT EXISTS type TEXT
    `);
    await pool.query(`
      ALTER TABLE images
      ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ
    `);
    await pool.query(`
      UPDATE images
      SET reviewed_at = COALESCE(updated_at, created_at)
      WHERE reviewed_at IS NULL
        AND LOWER(COALESCE(status, '')) IN ('approved', 'rejected')
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS collections (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS email_settings (
        id SERIAL PRIMARY KEY,
        sender_name TEXT,
        sender_email TEXT,
        reply_to TEXT,
        provider TEXT,
        smtp_host TEXT,
        smtp_port INTEGER,
        smtp_user TEXT,
        smtp_pass TEXT,
        smtp_secure BOOLEAN DEFAULT FALSE,
        imap_host TEXT,
        imap_port INTEGER,
        imap_user TEXT,
        imap_pass TEXT,
        imap_secure BOOLEAN DEFAULT FALSE,
        auth_required BOOLEAN DEFAULT TRUE,
        connection_timeout INTEGER DEFAULT 10000,
        daily_limit INTEGER DEFAULT 1000,
        max_per_minute INTEGER DEFAULT 60,
        enable_queue BOOLEAN DEFAULT TRUE,
        enable_logging BOOLEAN DEFAULT TRUE,
        enable_retry BOOLEAN DEFAULT TRUE,
        retry_attempts INTEGER DEFAULT 3,
        retry_delay INTEGER DEFAULT 60000,
        enable_bounce_handling BOOLEAN DEFAULT FALSE,
        enable_tracking_pixel BOOLEAN DEFAULT FALSE,
        enable_click_tracking BOOLEAN DEFAULT FALSE,
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_newsletter_smtp_settings (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        sender_name TEXT NOT NULL,
        sender_email TEXT NOT NULL,
        smtp_host TEXT NOT NULL,
        smtp_port INTEGER NOT NULL,
        smtp_user TEXT NOT NULL,
        smtp_pass TEXT NOT NULL,
        smtp_secure BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await pool.query(`
      ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS imap_host TEXT;
    `);
    await pool.query(`
      ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS imap_port INTEGER;
    `);
    await pool.query(`
      ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS imap_user TEXT;
    `);
    await pool.query(`
      ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS imap_pass TEXT;
    `);
    await pool.query(`
      ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS imap_secure BOOLEAN DEFAULT FALSE;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS email_templates (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        subject TEXT,
        body TEXT,
        variables TEXT[] DEFAULT ARRAY[]::TEXT[],
        template_type TEXT NOT NULL DEFAULT 'email' CHECK (template_type IN ('email', 'internal_message')),
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      ALTER TABLE email_templates
        ADD COLUMN IF NOT EXISTS template_type TEXT DEFAULT 'email';
    `);
    await pool.query(`
      ALTER TABLE email_templates
        ADD COLUMN IF NOT EXISTS enabled BOOLEAN DEFAULT TRUE;
    `);
    await pool.query(`
      ALTER TABLE email_templates
        ADD COLUMN IF NOT EXISTS is_default BOOLEAN DEFAULT FALSE;
    `);
    await pool.query(`
      UPDATE email_templates
      SET template_type = CASE WHEN template_type IS NULL OR template_type = '' THEN 'email' ELSE template_type END,
          enabled = COALESCE(enabled, TRUE),
          is_default = COALESCE(is_default, FALSE)
      WHERE id IS NOT NULL;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS email_logs (
        id SERIAL PRIMARY KEY,
        recipient TEXT NOT NULL,
        template_id INTEGER REFERENCES email_templates(id),
        subject TEXT,
        body TEXT,
        status TEXT,
        sender_email TEXT,
        error_message TEXT,
        retries INTEGER DEFAULT 0,
        delivered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS email_queue (
        id SERIAL PRIMARY KEY,
        job_id TEXT,
        payload JSONB,
        status TEXT DEFAULT 'queued',
        attempts INTEGER DEFAULT 0,
        last_error TEXT,
        scheduled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      ALTER TABLE email_queue
        ADD COLUMN IF NOT EXISTS recipient TEXT,
        ADD COLUMN IF NOT EXISTS event TEXT,
        ADD COLUMN IF NOT EXISTS template_id INTEGER,
        ADD COLUMN IF NOT EXISTS subject TEXT,
        ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ DEFAULT now(),
        ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS failed_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS error_message TEXT,
        ADD COLUMN IF NOT EXISTS related_user_id INTEGER,
        ADD COLUMN IF NOT EXISTS related_order_id BIGINT,
        ADD COLUMN IF NOT EXISTS related_asset_id BIGINT;
    `);
    await pool.query(`
      ALTER TABLE email_logs
        ADD COLUMN IF NOT EXISTS email_id TEXT,
        ADD COLUMN IF NOT EXISTS event TEXT,
        ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS failed_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS related_user_id INTEGER,
        ADD COLUMN IF NOT EXISTS related_order_id BIGINT,
        ADD COLUMN IF NOT EXISTS related_asset_id BIGINT,
        ADD COLUMN IF NOT EXISTS sender_email TEXT;
    `);

    await require('./email/logClear').ensureEmailLogClearJobSchema(pool);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS newsletter_subscribers (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT,
        segments TEXT[],
        subscribed BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS newsletter_campaigns (
        id SERIAL PRIMARY KEY,
        title TEXT,
        subject TEXT,
        body TEXT,
        sender_name TEXT,
        sender_email TEXT,
        status TEXT DEFAULT 'draft',
        scheduled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS newsletter_tracking (
        campaign_id INTEGER NOT NULL,
        recipient TEXT NOT NULL,
        status TEXT DEFAULT 'sent',
        opened_at TIMESTAMPTZ,
        clicked_at TIMESTAMPTZ,
        clicked_url TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (campaign_id, recipient)
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notification_rules (
        id SERIAL PRIMARY KEY,
        event_key TEXT UNIQUE NOT NULL,
        enable_email BOOLEAN DEFAULT TRUE,
        enable_internal BOOLEAN DEFAULT TRUE,
        enable_dashboard BOOLEAN DEFAULT TRUE,
        recipients TEXT[],
        schedule_time TEXT DEFAULT '11:00',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query("ALTER TABLE notification_rules ADD COLUMN IF NOT EXISTS schedule_time TEXT DEFAULT '11:00'");
    await pool.query("ALTER TABLE notification_rules ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb");

    await pool.query(`
      CREATE TABLE IF NOT EXISTS scheduled_emails (
        id SERIAL PRIMARY KEY,
        name TEXT,
        payload JSONB,
        cron_expression TEXT,
        next_run TIMESTAMPTZ,
        active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS marketing_campaigns (
        id SERIAL PRIMARY KEY,
        name TEXT,
        campaign_type TEXT,
        objective TEXT,
        status TEXT,
        budget NUMERIC DEFAULT 0,
        start_date DATE,
        end_date DATE,
        audience TEXT,
        priority TEXT,
        notes TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS contributor_offer_applications (
        id SERIAL PRIMARY KEY,
        offer_id INTEGER NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
        contributor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        baseline_asset_id BIGINT NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (offer_id, contributor_id)
      );
    `);
    await pool.query("ALTER TABLE contributor_offer_applications ADD COLUMN IF NOT EXISTS baseline_asset_id BIGINT");
    await pool.query(`
      UPDATE contributor_offer_applications applications
      SET baseline_asset_id = COALESCE(
        (SELECT MAX(images.id) FROM images WHERE images.uploaded_by = applications.contributor_id),
        0
      )
      WHERE baseline_asset_id IS NULL
    `);
    await pool.query("ALTER TABLE contributor_offer_applications ALTER COLUMN baseline_asset_id SET DEFAULT 0");
    await pool.query("ALTER TABLE contributor_offer_applications ALTER COLUMN baseline_asset_id SET NOT NULL");

    await pool.query(`
      CREATE TABLE IF NOT EXISTS coupon_codes (
        id SERIAL PRIMARY KEY,
        name TEXT,
        code TEXT UNIQUE,
        coupon_type TEXT,
        discount_type TEXT,
        discount_value NUMERIC DEFAULT 0,
        status TEXT DEFAULT 'active',
        start_at DATE,
        end_at DATE,
        usage_limit INTEGER DEFAULT 0,
        notes TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS coupon_redemptions (
        id SERIAL PRIMARY KEY,
        coupon_id INTEGER REFERENCES coupon_codes(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        amount NUMERIC DEFAULT 0,
        redeemed_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS coupon_usage_logs (
        id SERIAL PRIMARY KEY,
        coupon_id INTEGER REFERENCES coupon_codes(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS gift_cards (
        id SERIAL PRIMARY KEY,
        name TEXT,
        code TEXT UNIQUE,
        value NUMERIC DEFAULT 0,
        expiry_date DATE,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS gift_card_redemptions (
        id SERIAL PRIMARY KEY,
        gift_card_id INTEGER REFERENCES gift_cards(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        amount NUMERIC DEFAULT 0,
        redeemed_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS referral_programs (
        id SERIAL PRIMARY KEY,
        name TEXT,
        reward_type TEXT,
        signup_reward TEXT,
        purchase_reward TEXT,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS referral_rewards (
        id SERIAL PRIMARY KEY,
        referral_id INTEGER REFERENCES referral_programs(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reward TEXT,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_programs (
        id SERIAL PRIMARY KEY,
        name TEXT,
        points_system TEXT,
        reward_level TEXT,
        bonus_points TEXT,
        expiry_days TEXT,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS loyalty_points (
        id SERIAL PRIMARY KEY,
        loyalty_id INTEGER REFERENCES loyalty_programs(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        points INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS bundle_offers (
        id SERIAL PRIMARY KEY,
        name TEXT,
        bundle_assets TEXT,
        bundle_discount TEXT,
        bundle_price TEXT,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS flash_sales (
        id SERIAL PRIMARY KEY,
        name TEXT,
        discount_rule TEXT,
        status TEXT DEFAULT 'scheduled',
        start_date DATE,
        end_date DATE,
        featured_placement TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS marketing_banners (
        id SERIAL PRIMARY KEY,
        name TEXT,
        placement TEXT,
        priority TEXT,
        schedule TEXT,
        status TEXT DEFAULT 'draft',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS marketing_popups (
        id SERIAL PRIMARY KEY,
        name TEXT,
        trigger TEXT,
        schedule TEXT,
        status TEXT DEFAULT 'draft',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS announcement_bar (
        id SERIAL PRIMARY KEY,
        name TEXT,
        text TEXT,
        schedule TEXT,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_email_campaigns (
        id SERIAL PRIMARY KEY,
        name TEXT,
        subject TEXT,
        schedule TEXT,
        audience TEXT,
        status TEXT DEFAULT 'draft',
        body TEXT,
        recipients JSONB DEFAULT '[]'::jsonb,
        attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        scheduled_at TIMESTAMPTZ,
        sent_at TIMESTAMPTZ,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    await pool.query(`
      ALTER TABLE promotion_email_campaigns
      ADD COLUMN IF NOT EXISTS body TEXT,
      ADD COLUMN IF NOT EXISTS recipients JSONB DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_email_logs (
        id SERIAL PRIMARY KEY,
        campaign_id INTEGER REFERENCES promotion_email_campaigns(id) ON DELETE CASCADE,
        recipient TEXT,
        status TEXT,
        opened_at TIMESTAMPTZ,
        clicked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_analytics (
        id SERIAL PRIMARY KEY,
        resource_type TEXT,
        resource_id INTEGER,
        metric TEXT,
        value NUMERIC DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_push_notifications (
        id SERIAL PRIMARY KEY,
        name TEXT,
        channel TEXT,
        audience TEXT,
        schedule TEXT,
        status TEXT DEFAULT 'draft',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS automation_rules (
        id SERIAL PRIMARY KEY,
        name TEXT,
        trigger TEXT,
        channel TEXT,
        status TEXT DEFAULT 'active',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS promotion_activity_logs (
        id SERIAL PRIMARY KEY,
        action TEXT,
        details TEXT,
        actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT now(),
        metadata JSONB DEFAULT '{}'::jsonb
      );
    `);

    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS phone TEXT,
      ADD COLUMN IF NOT EXISTS country TEXT,
      ADD COLUMN IF NOT EXISTS custom_permissions JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS otp_enabled BOOLEAN DEFAULT true,
      ADD COLUMN IF NOT EXISTS otp_code TEXT,
      ADD COLUMN IF NOT EXISTS otp_context TEXT,
      ADD COLUMN IF NOT EXISTS otp_code_expires_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS contributor_cooling_until TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deletion_backup_status TEXT,
      ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
    `);

    await pool.query(`
      UPDATE users
      SET is_super_admin = true
      WHERE role = 'admin' AND (is_super_admin IS NULL OR is_super_admin = false);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS bulk_upload_sessions (
        id SERIAL PRIMARY KEY,
        contributor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT DEFAULT 'pending',
        assets_count INTEGER DEFAULT 0,
        completed_count INTEGER DEFAULT 0,
        failed_count INTEGER DEFAULT 0,
        upload_size NUMERIC DEFAULT 0,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS bulk_upload_files (
        id SERIAL PRIMARY KEY,
        session_id INTEGER REFERENCES bulk_upload_sessions(id) ON DELETE CASCADE,
        filename TEXT,
        filesize NUMERIC DEFAULT 0,
        status TEXT DEFAULT 'pending',
        title TEXT,
        description TEXT,
        category TEXT,
        collection TEXT,
        license TEXT,
        visibility TEXT,
        price NUMERIC DEFAULT 0,
        keywords TEXT,
        release_info TEXT,
        copyright_info TEXT,
        contributor_notes TEXT,
        error TEXT,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS bulk_upload_logs (
        id SERIAL PRIMARY KEY,
        session_id INTEGER REFERENCES bulk_upload_sessions(id) ON DELETE CASCADE,
        contributor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action TEXT,
        message TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS bulk_upload_errors (
        id SERIAL PRIMARY KEY,
        session_id INTEGER REFERENCES bulk_upload_sessions(id) ON DELETE CASCADE,
        file_id INTEGER REFERENCES bulk_upload_files(id) ON DELETE CASCADE,
        message TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        order_number TEXT UNIQUE,
        invoice_number TEXT UNIQUE,
        customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        customer_name TEXT,
        customer_country TEXT,
        customer_phone TEXT,
        order_type TEXT,
        currency TEXT DEFAULT 'USD',
        exchange_rate NUMERIC DEFAULT 1,
        subtotal NUMERIC DEFAULT 0,
        discount NUMERIC DEFAULT 0,
        tax NUMERIC DEFAULT 0,
        total_amount NUMERIC DEFAULT 0,
        coupon_code TEXT,
        payment_gateway TEXT,
        payment_method TEXT,
        transaction_id TEXT,
        payment_status TEXT,
        order_status TEXT,
        download_status TEXT,
        refund_status TEXT DEFAULT 'none',
        support_status TEXT,
        assets_count INTEGER DEFAULT 0,
        downloads_count INTEGER DEFAULT 0,
        contributor_earnings NUMERIC DEFAULT 0,
        platform_commission NUMERIC DEFAULT 0,
        flash_sale_id INTEGER REFERENCES flash_sales(id) ON DELETE SET NULL,
        bundle_offer_id INTEGER REFERENCES bundle_offers(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT now(),
        updated_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    await pool.query(`
      ALTER TABLE orders
      ADD COLUMN IF NOT EXISTS flash_sale_id INTEGER REFERENCES flash_sales(id) ON DELETE SET NULL
    `);
    await pool.query(`
      ALTER TABLE orders
      ADD COLUMN IF NOT EXISTS bundle_offer_id INTEGER REFERENCES bundle_offers(id) ON DELETE SET NULL
    `);
    await pool.query(`
      ALTER TABLE orders
      ADD COLUMN IF NOT EXISTS customer_city TEXT,
      ADD COLUMN IF NOT EXISTS customer_state TEXT
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        asset_id INTEGER,
        title TEXT,
        category TEXT,
        license TEXT,
        contributor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        contributor_username TEXT,
        credit_amount INTEGER,
        quantity INTEGER DEFAULT 1,
        unit_price NUMERIC DEFAULT 0,
        total_price NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        download_status TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE order_items ADD COLUMN IF NOT EXISTS credit_amount INTEGER`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        amount NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        gateway TEXT,
        transaction_id TEXT,
        status TEXT,
        authorization_code TEXT,
        response JSONB,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS refunds (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        amount NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        status TEXT,
        reason TEXT,
        note TEXT,
        approved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_notes (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        visibility TEXT DEFAULT 'admin',
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_activity_logs (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        event TEXT,
        actor_role TEXT,
        details JSONB,
        ip_address TEXT,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        invoice_number TEXT UNIQUE,
        customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        amount NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        status TEXT DEFAULT 'issued',
        issued_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payment_logs (
        id SERIAL PRIMARY KEY,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        gateway TEXT,
        event TEXT,
        payload JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS customer_downloads (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        image_id INTEGER REFERENCES images(id) ON DELETE CASCADE,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        download_token TEXT,
        license TEXT,
        expires_at TIMESTAMPTZ,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS earnings (
        id SERIAL PRIMARY KEY,
        contributor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
        asset_id INTEGER REFERENCES images(id) ON DELETE SET NULL,
        amount NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        commission_rate NUMERIC DEFAULT 0,
        status TEXT DEFAULT 'pending',
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);
    await pool.query(`
      ALTER TABLE contributor_offer_applications
      ADD COLUMN IF NOT EXISTS benefit_earning_id INTEGER REFERENCES earnings(id) ON DELETE SET NULL
    `);
    await pool.query(`
      ALTER TABLE contributor_offer_applications
      ADD COLUMN IF NOT EXISTS benefit_approved_at TIMESTAMPTZ
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS analytics (
        id SERIAL PRIMARY KEY,
        event_type TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        entity_type TEXT,
        entity_id INTEGER,
        amount NUMERIC DEFAULT 0,
        currency TEXT DEFAULT 'USD',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        image_id INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, image_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_image_unique ON favorites(user_id, image_id);
      CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON favorites(user_id);
      CREATE INDEX IF NOT EXISTS idx_favorites_image_id ON favorites(image_id);
    `);
    promotionNewsletterSchemaReady = true;
  } catch (err) {
    console.error('Failed to ensure database schema exists:', err.message || err);
  }
})();
/* ---------------- ADMIN MIDDLEWARE ---------------- */

async function verifySuperAdmin(
  req,
  res,
  next
) {
  try {
    const authHeader =
      req.headers["authorization"];

    if (!authHeader) {
      return res
        .status(401)
        .json("Access denied");
    }

    const token = authHeader.split(" ")[1];
    const decoded = verifyJwtToken(token);
    authenticatedUserId = decoded.user;

    const user = await pool.query(
      `
      SELECT role
      FROM users
      WHERE id = $1
      `,
      [decoded.user]
    );

    if (user.rows.length === 0) {
      return res
        .status(404)
        .json("User not found");
    }

    if (
      user.rows[0].role !== "admin"
    ) {
      return res
        .status(403)
        .json("Admin access only");
    }

    req.user = { id: decoded.user };
    next();
  } catch (err) {
    console.error(err);
    res.status(401).json("Invalid token");
  }
}

/* ---------------- HEALTH CHECK ---------------- */

app.get("/health", async (req, res) => {

  try {

    const result = await pool.query(
      "SELECT NOW()"
    );

    res.json(result.rows);

  } catch (err) {

    console.error(err);

    res.status(500).json({ error: "Database connection error" });

  }

});

/* ---------------- REGISTER ---------------- */

app.post("/register", async (req, res) => {

  try {

    const {
  fullName,
  username,
  email,
  password,
  accountType,
  identityNumber
} = req.body;

const existingUser = await pool.query(
  `
  SELECT *
  FROM users
  WHERE username = $1
     OR email = $2
  `,
  [username, email]
);


if (existingUser.rows.length > 0) {
  return res
    .status(400)
    .json("Username or email already exists.");
}

    const saltRounds = 10;

    const hashedPassword =
      await bcrypt.hash(
        password,
        saltRounds
      );

    const newUser = await pool.query(

      `
      INSERT INTO users
(
  full_name,
  username,
  email,
  password,
  role,
  identity_number,
  status,
  contributor_cooling_until
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *
      `,

      [
  fullName,
  username,
  email,
  hashedPassword,
  accountType,
  identityNumber || null,
  "pending",
  accountType === "contributor" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null
]

    );

    const createdUser = newUser.rows[0];

    // Send registration OTP email
    const otpResult = await sendRegistrationOtpEmail(createdUser);

    if (!otpResult.sent && !otpResult.debugOnly) {
      // If OTP email fails, delete the user we just created
      await pool.query('DELETE FROM users WHERE id = $1', [createdUser.id]);
      console.error('OTP email failed - registration rolled back');
      return res.status(500).json("Failed to send OTP email. Please try registering again.");
    }

    if (otpResult.debugOnly) {
      console.warn(`OTP delivery debug mode enabled for ${createdUser.email}; manual verification can continue using the stored code.`);
    }

    // Trigger notification event
    const eventKey = accountType === "contributor" ? "new_contributor" : "new_customer";
    await triggerNotificationEvent(eventKey, createdUser);

    res.json({
      message: "Registration successful. OTP sent to your email. Enter it below to verify your account.",
      user: createdUser
    });

  } catch (err) {

    console.error(err.message);

    res.status(500).send(
      "Server error"
    );

  }

});

app.post("/verify-registration-otp", async (req, res) => {
  try {
    const { identifier, otp } = req.body;

    if (!otp || !identifier) {
      return res.status(400).json("Email/username and OTP are required");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const now = new Date();
    const storedOtp = String(userRow.otp_code || "").trim();
    const expiresAt = userRow.otp_code_expires_at ? new Date(userRow.otp_code_expires_at) : null;

    // Verify OTP
    if (!storedOtp || !expiresAt || expiresAt < now || userRow.otp_context !== "registration") {
      return res.status(401).json("Invalid or expired OTP");
    }

    if (storedOtp !== otp) {
      return res.status(401).json("Invalid OTP");
    }

    // Clear OTP data and mark account as verified
    await pool.query(
      `UPDATE users
       SET otp_code = NULL,
           otp_context = NULL,
           otp_code_expires_at = NULL,
           status = CASE WHEN role = 'contributor' THEN 'pending' ELSE 'active' END
       WHERE id = $1`,
      [userRow.id]
    );

    res.json({ message: "Account verified successfully. You can now log in." });
  } catch (err) {
    console.error('Verify registration OTP error:', err.message || err);
    res.status(500).json("Server error");
  }
});

app.post("/resend-registration-otp", async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier) {
      return res.status(400).json("Email or username is required");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    
    // Send registration OTP email
    const result = await sendRegistrationOtpEmail(userRow);
    
    if (!result.sent) {
      return res.status(500).json("Failed to send OTP email");
    }

    res.json({ message: "OTP resent to your email.", expiresAt: result.expiresAt });
  } catch (err) {
    console.error('Resend registration OTP error:', err.message || err);
    res.status(500).json("Server error");
  }
});

/* ---------------- LOGIN ---------------- */

app.post("/login", async (req, res) => {

  try {

    const {
      identifier,
      email,
      password,
      otp
    } = req.body;

    const loginIdentifier = typeof identifier === "string"
      ? identifier.trim()
      : (typeof email === "string" ? email.trim() : "");

    if (!loginIdentifier || !password) {
      await createFailedLoginNotification({ identifier: loginIdentifier, reason: 'username or password was not provided', ipAddress: getClientIp(req) });
      return res.status(400).json(
        "Email/username and password are required"
      );
    }

    const user = await pool.query(

      `
      SELECT *
      FROM users
      WHERE email ILIKE $1
         OR username ILIKE $2
      `,

      [loginIdentifier, loginIdentifier]

    );

    if (user.rows.length === 0) {
      await createFailedLoginNotification({ identifier: loginIdentifier, reason: 'user not found', ipAddress: getClientIp(req) });

      return res.status(401).json(
        "Invalid email or username"
      );

    }

    const userRow = user.rows[0];
    const isAdminAccount = String(userRow.role || "").trim().toLowerCase() === "admin";
    const adminLoginGate = isAdminAccount
      ? await adminLoginSecurity.prepareAdminLoginAttempt(pool, userRow.id, {
        challengeId: req.body?.adminChallengeId,
      })
      : null;
    if (adminLoginGate && !adminLoginGate.allowed) {
      return res.status(429).json({
        code: adminLoginGate.code,
        message: adminLoginGate.code === "ADMIN_LOGIN_ATTEMPT_IN_PROGRESS"
          ? adminLoginGate.message
          : adminLoginGate.delaySeconds > 0
            ? `Too many incorrect admin passwords. Try again in ${adminLoginGate.delaySeconds} seconds, or use Forgot Password.`
            : "The admin password attempt is ready. Submit Login again to continue.",
        ...(adminLoginGate.cooldownUntil ? { cooldownUntil: adminLoginGate.cooldownUntil } : {}),
        ...(adminLoginGate.challengeId ? { challengeId: adminLoginGate.challengeId } : {}),
        delaySeconds: adminLoginGate.delaySeconds,
      });
    }
    if (adminLoginGate?.attemptClaimId) {
      res.once("finish", () => {
        adminLoginSecurity.releaseAdminLoginAttempt(
          pool,
          userRow.id,
          adminLoginGate.attemptClaimId
        ).catch((error) => {
          console.error("Could not release admin login attempt claim:", error.message || error);
        });
      });
    }

    const eligibleForLoginSecurity = loginSecurity.isEligibleRole(userRow.role);
    const loginGate = await loginSecurity.prepareLoginAttempt(pool, {
      userId: userRow.id,
      role: userRow.role,
      challengeId: req.body?.challengeId,
      browserLocation: req.body?.browserLocation,
    });

    if (!loginGate.allowed) {
      if (loginGate.code === "LOGIN_LOCATION_CHALLENGE") {
        return res.status(429).json({
          code: loginGate.code,
          message: "Share your browser location to continue now, or wait for the one-minute hold to end. Only one attempt is available.",
          challengeId: loginGate.challengeId,
          cooldownUntil: loginGate.cooldownUntil,
        });
      }
      if (loginGate.code === "LOGIN_CHALLENGE_ATTEMPT_USED") {
        return res.status(429).json({
          code: loginGate.code,
          message: loginGate.message,
        });
      }

      const passwordMatches = await bcrypt.compare(password, userRow.password);
      let supportToken = null;
      let support = { available: false, nextAllowedAt: null, sent: 0 };
      if (passwordMatches && eligibleForLoginSecurity) {
        supportToken = await loginSecurity.issueSupportToken(pool, userRow.id);
        support = await loginSecurity.getSupportMessageAvailability(pool, userRow.id);
      }
      return res.status(423).json({
        ...loginGate,
        message: loginGate.stage === "permanent"
          ? "This account is permanently blocked. Only an administrator can unblock it."
          : `Login is locked until ${loginGate.lockUntil}.`,
        ...(supportToken ? { supportToken } : {}),
        ...(supportToken ? {
          account: {
            maskedUsername: loginSecurity.maskUsername(userRow.username),
            maskedEmail: loginSecurity.maskEmail(userRow.email),
          },
        } : {}),
        support,
      });
    }

    const validPassword = await bcrypt.compare(password, userRow.password);

    if (!validPassword) {
      const reportedIpAddress = getClientIp(req);
      const locationAudit = await createFailedLoginNotification({
        username: userRow.username,
        reason: 'invalid password',
        ipAddress: reportedIpAddress
      });
      if (isAdminAccount) {
        const transition = await adminLoginSecurity.recordAdminPasswordFailure(pool, userRow.id);
        if (adminLoginGate.escalated) {
          let alertSent = false;
          try {
            await sendAdminLoginFailureAlert({
              userRow,
              locationAudit,
              browserLocation: req.body?.browserLocation,
            });
            alertSent = true;
          } catch (mailError) {
            console.error("Could not email the admin login alert:", mailError.message || mailError);
          }
          return res.status(alertSent ? 401 : 503).json({
            code: "ADMIN_LOGIN_ESCALATED",
            message: alertSent
              ? "Invalid password. A security alert was sent to the configured admin email."
              : "Invalid password. The security alert could not be sent; try again or contact support.",
          });
        }
        if (transition.delaySeconds > 0) {
          return res.status(429).json({
            code: "ADMIN_LOGIN_COOLDOWN",
            message: `Too many incorrect admin passwords. Wait ${transition.delaySeconds} seconds before the next attempt, or use Forgot Password.`,
            cooldownUntil: transition.state.cooldown_until,
            challengeId: transition.state.cooldown_challenge_id,
            delaySeconds: transition.delaySeconds,
          });
        }
        if (transition.escalated) {
          return res.status(401).json({
            code: "ADMIN_LOGIN_ESCALATED",
            message: "Invalid password. Future successful sign-ins will require an OTP sent to the configured admin email.",
          });
        }
        return res.status(401).json("Invalid password");
      }

      const transition = await loginSecurity.recordFailedPassword(pool, {
        userId: userRow.id,
        role: userRow.role,
        ipAddress: locationAudit.ipAddress || reportedIpAddress,
        ipGeoLocation: locationAudit.geoLocation,
        ipGeoMapUrl: locationAudit.mapUrl,
        browserLocation: req.body?.browserLocation,
      });

      if (transition.escalation
        && !["challenge_initial", "challenge_escalated"].includes(transition.escalation)) {
        try {
          await pool.query("DELETE FROM auth_sessions WHERE user_id = $1", [userRow.id]);
        } catch (sessionError) {
          console.error("Could not revoke sessions for locked user:", sessionError.message || sessionError);
        }
        try {
          await createLoginSecurityAdminAlert({
            username: userRow.username,
            stage: transition.stage,
            attempts: transition.attempts,
          });
        } catch (notificationError) {
          console.error("Could not notify administrators about login lock:", notificationError.message || notificationError);
        }
      }

      if (["challenge_initial", "challenge_escalated"].includes(transition.stage)) {
        return res.status(429).json({
          code: "LOGIN_LOCATION_CHALLENGE",
          message: "Share your browser location to continue now, or wait for the one-minute hold to end. Only one attempt is available.",
          challengeId: transition.state.challenge_id,
          cooldownUntil: transition.state.cooldown_until,
        });
      }
      if (["locked_30m", "locked_7d", "permanent"].includes(transition.stage)) {
        const support = await loginSecurity.getSupportMessageAvailability(pool, userRow.id);
        return res.status(423).json({
          code: transition.stage === "permanent" ? "LOGIN_PERMANENTLY_BLOCKED" : "LOGIN_TEMPORARILY_BLOCKED",
          stage: transition.stage,
          lockUntil: transition.state.lock_until,
          message: transition.stage === "permanent"
            ? "This account is permanently blocked. Only an administrator can unblock it."
            : `Login is locked until ${transition.state.lock_until}.`,
          support,
        });
      }

      return res.status(401).json("Invalid password");

    }

    if (userRow.deletion_requested_at && new Date(userRow.deletion_requested_at).getTime() > Date.now()) {
      await pool.query(
        `UPDATE users
         SET status = 'blocked', deletion_backup_status = COALESCE(deletion_backup_status, status)
         WHERE id = $1 AND status IS DISTINCT FROM 'blocked'`,
        [userRow.id]
      );
      await createFailedLoginNotification({ username: userRow.username, reason: 'account deletion cooling period is active', ipAddress: getClientIp(req) });
      return res.status(403).json({
        message: "This account is in a 60-minute deletion cooling period and cannot log in until it is cancelled or the timer expires.",
        deletion_requested_at: new Date(userRow.deletion_requested_at).toISOString()
      });
    }

    let normalizedStatus = String(userRow.status || "").trim().toLowerCase();

    if (normalizedStatus === "blocked") {
      await createFailedLoginNotification({ username: userRow.username, reason: 'account is blocked', ipAddress: getClientIp(req) });
      return res.status(403).json(
        "Your account has been blocked. Please contact support."
      );
    }

    if (userRow.role === "contributor" && normalizedStatus === "pending" && userRow.contributor_cooling_until) {
      const coolingUntil = new Date(userRow.contributor_cooling_until);
      if (coolingUntil <= new Date()) {
        await pool.query(`UPDATE users SET status = 'active', contributor_cooling_until = NULL WHERE id = $1`, [userRow.id]);
        normalizedStatus = "active";
      }
    }

    if (normalizedStatus === "pending") {
      const coolingUntil = userRow.contributor_cooling_until ? new Date(userRow.contributor_cooling_until) : null;
      const remainingSeconds = coolingUntil ? Math.max(0, Math.ceil((coolingUntil.getTime() - Date.now()) / 1000)) : 0;
      if (userRow.role === "contributor" && remainingSeconds > 0) {
        const remainingHours = Math.floor(remainingSeconds / 3600);
        const remainingMinutes = Math.ceil((remainingSeconds % 3600) / 60);
        return res.status(403).json({
          message: `Your contributor account will be active in ${remainingHours}h ${remainingMinutes}m.`,
          coolingUntil: coolingUntil.toISOString(),
          remainingSeconds
        });
      }
      await createFailedLoginNotification({ username: userRow.username, reason: 'account is pending verification', ipAddress: getClientIp(req) });
      return res.status(403).json(
        "Your account is pending verification. Please verify your email with the OTP code sent to you."
      );
    }

    if (userRow.role === "contributor" && normalizedStatus !== "active") {
      await createFailedLoginNotification({ username: userRow.username, reason: 'contributor account is awaiting approval', ipAddress: getClientIp(req) });
      return res.status(403).json(
        "Your contributor account is awaiting admin approval."
      );
    }

    await loginSecurity.markPasswordAccepted(pool, { userId: userRow.id, role: userRow.role });

    const adminEscalatedLogin = Boolean(isAdminAccount && adminLoginGate?.escalated);
    const otpEnabled = adminEscalatedLogin || userRow.otp_enabled !== false;
    const requiredOtpContext = adminEscalatedLogin ? "admin_security_login" : "login";
    const sendRequiredLoginOtp = adminEscalatedLogin
      ? sendAdminSecurityLoginOtpEmail
      : sendLoginOtpEmail;
    let adminSecurityOtpVerified = false;

    if (otpEnabled) {
      const suppliedOtp = typeof otp === "string" ? otp.trim() : "";
      const storedOtp = String(userRow.otp_code || "").trim();
      const expiresAt = userRow.otp_code_expires_at ? new Date(userRow.otp_code_expires_at) : null;
      const now = new Date();

      if (!suppliedOtp) {
        const otpResult = await sendRequiredLoginOtp(userRow);
        if (!otpResult.sent) {
          return res.status(503).json(otpResult.error || "Unable to send login OTP right now. Please try again later.");
        }
        return res.status(202).json({
          message: adminEscalatedLogin
            ? "A security OTP was sent to the configured admin email. Enter it to complete login."
            : "OTP sent to your registered email. Please enter it to complete login."
        });
      }

      if (!storedOtp || !expiresAt || expiresAt < now || userRow.otp_context !== requiredOtpContext) {
        const otpResult = await sendRequiredLoginOtp(userRow);
        if (!otpResult.sent) {
          return res.status(503).json(otpResult.error || "Unable to send login OTP right now. Please try again later.");
        }
        return res.status(202).json({
          message: adminEscalatedLogin
            ? "The security OTP expired or was missing. A new code was sent to the configured admin email."
            : "OTP expired or missing. A new code has been sent."
        });
      }

      if (storedOtp !== suppliedOtp) {
        await createFailedLoginNotification({ username: userRow.username, reason: 'invalid OTP', ipAddress: getClientIp(req) });
        return res.status(401).json("Invalid OTP");
      }

      adminSecurityOtpVerified = adminEscalatedLogin;
      await pool.query(
        `UPDATE users
         SET otp_code = NULL,
             otp_context = NULL,
             otp_code_expires_at = NULL
         WHERE id = $1`,
        [userRow.id]
      );
    }

    const sessionId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO auth_sessions (session_id, user_id, last_activity_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (session_id) DO UPDATE SET last_activity_at = NOW()`,
      [sessionId, userRow.id]
    );
    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [userRow.id]);
    if (isAdminAccount) {
      try {
        if (adminSecurityOtpVerified) {
          await adminLoginSecurity.recordAdminOtpLoginSuccess(pool, userRow.id);
        } else if (!adminEscalatedLogin) {
          await adminLoginSecurity.recordAdminPasswordSuccess(pool, userRow.id);
        }
      } catch (securityError) {
        try {
          await pool.query("DELETE FROM auth_sessions WHERE session_id = $1", [sessionId]);
        } catch (cleanupError) {
          console.error("Could not remove incomplete admin session:", cleanupError.message || cleanupError);
        }
        throw securityError;
      }
    }

    const token = signJwtToken(
      {
        user: userRow.id,
        sid: sessionId
      },
      { expiresIn: "7d" }
    );

    const loginCustomPermissions = userRow.custom_permissions || {};

    res.cookie('authToken', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    res.cookie('session_id', sessionId, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    // Send notification event, but don't fail login if it fails
    try {
      await triggerNotificationEvent('sign_in', {
        id: userRow.id,
        role: userRow.role,
        email: userRow.email,
        username: userRow.username,
        full_name: userRow.full_name || userRow.username
      });
    } catch (notificationErr) {
      console.error('Failed to send login notification:', notificationErr.message);
    }

    res.json({
      token,
      userId: userRow.id,
      username: userRow.username,
      role: userRow.role,
      email: userRow.email,
      fullName: userRow.full_name || userRow.username || "",
      custom_permissions: loginCustomPermissions
    });

  } catch (err) {

    console.error(err.message);

    res.status(500).send(
      "Server error"
    );

  }

});

app.post("/login/security-message", async (req, res) => {
  try {
    const result = await loginSecurity.sendLoginSecurityMessage(pool, {
      token: req.body?.supportToken,
      body: req.body?.message,
      replyEmail: req.body?.replyEmail,
    });
    if (result.error) {
      return res.status(result.status).json(result);
    }

    const details = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.email
       FROM login_security_state s
       JOIN users u ON u.id = s.user_id
       WHERE s.support_token_hash = $1`,
      [crypto.createHash("sha256").update(req.body.supportToken).digest("hex")]
    );
    const account = details.rows[0];
    if (account) {
      const admins = await pool.query("SELECT username FROM users WHERE role = 'admin' AND username IS NOT NULL");
      const replyEmail = typeof req.body?.replyEmail === "string" && req.body.replyEmail.trim()
        ? req.body.replyEmail.trim()
        : account.email;
      const notification = `Login-block support message from ${account.full_name || account.username} (${account.username}, ${account.email}). Reply email: ${replyEmail || "not available"}.\n\n${String(req.body.message).trim().slice(0, 1000)}`;
      for (const admin of admins.rows) {
        await pool.query(
          "INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)",
          [admin.username, notification]
        );
      }
    }
    const updatedSupport = details.rows[0]
      ? await loginSecurity.getSupportMessageAvailability(pool, details.rows[0].id)
      : { available: false, nextAllowedAt: null, sent: 0 };
    return res.status(201).json({ sent: true, support: updatedSupport });
  } catch (error) {
    console.error("Failed to send login security support message:", error.message || error);
    return res.status(500).json({ error: "Could not send support message." });
  }
});

app.post("/login/security-support/access", async (req, res) => {
  try {
    const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
    if (!identifier) {
      return res.status(400).json({ error: "Email or username is required." });
    }

    const result = await pool.query(
      `SELECT u.id, u.username, u.email, u.role, s.stage
       FROM users u
       JOIN login_security_state s ON s.user_id = u.id
       WHERE u.email ILIKE $1 OR u.username ILIKE $2`,
      [identifier, identifier]
    );
    const account = result.rows[0];
    if (
      !account
      || !loginSecurity.isEligibleRole(account.role)
      || !["locked_7d", "permanent"].includes(account.stage)
    ) {
      return res.status(404).json({ error: "Support messaging is not available for this account." });
    }

    const supportToken = await loginSecurity.issueSupportToken(pool, account.id);
    const support = await loginSecurity.getSupportMessageAvailability(pool, account.id);
    return res.json({
      supportToken,
      support,
      account: {
        maskedUsername: loginSecurity.maskUsername(account.username),
        maskedEmail: loginSecurity.maskEmail(account.email),
      },
    });
  } catch (error) {
    console.error("Could not open login security support form:", error.message || error);
    return res.status(500).json({ error: "Could not open the support form." });
  }
});

app.post("/logout", async (req, res) => {
  try {
    const { email, username, full_name } = req.body || {};
    let authenticatedUser = null;
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.authToken;
      if (token) {
        const decoded = verifyJwtToken(token);
        if (decoded.sid) {
          await pool.query('DELETE FROM auth_sessions WHERE session_id = $1', [decoded.sid]);
        }
        const userResult = await pool.query('SELECT id, role, email, username, full_name FROM users WHERE id = $1', [decoded.user]);
        authenticatedUser = userResult.rows[0] || null;
      }
    } catch (authErr) {
      console.warn('Logout activity identity unavailable:', authErr.message || authErr);
    }
    if (authenticatedUser || email || username || full_name) {
      await triggerNotificationEvent('logout', {
        id: authenticatedUser?.id,
        role: authenticatedUser?.role,
        email: authenticatedUser?.email || email,
        username: authenticatedUser?.username || username,
        full_name: authenticatedUser?.full_name || full_name
      });
    }
    // Clear the auth cookie
    res.clearCookie('authToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict'
    });
    res.clearCookie('session_id', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/'
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout notification failed', err);
    res.status(500).json({ error: 'Logout notification failed' });
  }
});

app.post("/forgot-password", async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier) {
      return res.status(400).json("Email or username is required");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const result = await sendRecoveryOtpEmail(userRow);

    if (!result.sent) {
      return res.status(500).json(result.error || "Failed to send recovery OTP email");
    }

    res.json({ message: getRecoveryOtpDeliveryMessage(result) });
  } catch (err) {
    console.error('Forgot password error:', err.message || err);
    res.status(500).json("Server error");
  }
});

app.post("/forgot-password/resend-otp", async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier) {
      return res.status(400).json("Email or username is required");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const result = await sendRecoveryOtpEmail(userRow);

    if (!result.sent) {
      return res.status(500).json(result.error || "Failed to resend recovery OTP email");
    }

    res.json({ message: getRecoveryOtpDeliveryMessage(result, true) });
  } catch (err) {
    console.error('Forgot password resend OTP error:', err.message || err);
    res.status(500).json("Server error");
  }
});

app.post("/forgot-password/verify-otp", async (req, res) => {
  try {
    const { identifier, otp } = req.body;

    if (!identifier || !otp) {
      return res.status(400).json("Email/username and OTP are required");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const now = new Date();
    const storedOtp = String(userRow.otp_code || "").trim();
    const expiresAt = userRow.otp_code_expires_at ? new Date(userRow.otp_code_expires_at) : null;

    if (!storedOtp || !expiresAt || expiresAt < now || userRow.otp_context !== "recovery") {
      return res.status(401).json("Invalid or expired OTP");
    }

    if (storedOtp !== String(otp).trim()) {
      return res.status(401).json("Invalid OTP");
    }

    res.json({ message: "OTP verified. Please set your new password." });
  } catch (err) {
    console.error('Verify OTP error:', err.message || err);
    res.status(500).json("Server error");
  }
});

app.post("/forgot-password/reset-password", async (req, res) => {
  try {
    const { identifier, otp, newPassword, confirmPassword } = req.body;

    if (!identifier || !otp) {
      return res.status(400).json("Email/username and OTP are required");
    }

    if (!newPassword || !confirmPassword) {
      return res.status(400).json("New password and confirm password are required");
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json("New password and confirm password do not match");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const now = new Date();
    const storedOtp = String(userRow.otp_code || "").trim();
    const expiresAt = userRow.otp_code_expires_at ? new Date(userRow.otp_code_expires_at) : null;

    if (!storedOtp || !expiresAt || expiresAt < now || userRow.otp_context !== "recovery") {
      return res.status(401).json("Invalid or expired OTP");
    }

    if (storedOtp !== String(otp).trim()) {
      return res.status(401).json("Invalid OTP");
    }

    const hashedPassword = await bcrypt.hash(String(newPassword), 10);
    const adminSecurityReset = await saveRecoveredPassword(userRow, hashedPassword);

    res.json({
      message: "Password reset successful. Please log in with your new password.",
      adminSecurityReset,
    });
  } catch (err) {
    console.error('Reset password error:', err.message || err);
    res.status(500).json("Server error");
  }
});

app.post("/forgot-password/confirm-otp", async (req, res) => {
  try {
    const { identifier, otp, newPassword, confirmPassword } = req.body;

    if (!identifier || !otp) {
      return res.status(400).json("Email/username and OTP are required");
    }

    if (!newPassword || !confirmPassword) {
      return res.status(400).json("New password and confirm password are required");
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json("New password and confirm password do not match");
    }

    const identifierTrimmed = String(identifier).trim();
    const user = await pool.query(
      `SELECT * FROM users WHERE email ILIKE $1 OR username ILIKE $2`,
      [identifierTrimmed, identifierTrimmed]
    );

    if (user.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const userRow = user.rows[0];
    const now = new Date();
    const storedOtp = String(userRow.otp_code || "").trim();
    const expiresAt = userRow.otp_code_expires_at ? new Date(userRow.otp_code_expires_at) : null;

    if (!storedOtp || !expiresAt || expiresAt < now || userRow.otp_context !== "recovery") {
      return res.status(401).json("Invalid or expired OTP");
    }

    if (storedOtp !== String(otp).trim()) {
      return res.status(401).json("Invalid OTP");
    }

    const hashedPassword = await bcrypt.hash(String(newPassword), 10);
    const adminSecurityReset = await saveRecoveredPassword(userRow, hashedPassword);

    res.json({
      message: "Password reset successful. Please log in with your new password.",
      adminSecurityReset,
    });
  } catch (err) {
    console.error('Confirm OTP error:', err.message || err);
    res.status(500).json("Server error");
  }
});

/* ---------------- DASHBOARD ---------------- */

app.get("/admin/promotions/customers", verifyAdmin, async (req, res) => {
  try {
    const customers = await pool.query(
      `SELECT id, username
       FROM users
       WHERE LOWER(BTRIM(COALESCE(role, ''))) = 'customer'
         AND LOWER(BTRIM(COALESCE(status, ''))) = 'active'
         AND NULLIF(BTRIM(username), '') IS NOT NULL
         AND NULLIF(BTRIM(email), '') IS NOT NULL
       ORDER BY LOWER(username), id`
    );
    return res.json(customers.rows);
  } catch (err) {
    console.error("Failed to load active promotion customers", err);
    return res.status(500).json({ error: "Failed to load active customers." });
  }
});

app.get("/admin/promotions/contributors", verifyAdmin, async (req, res) => {
  try {
    const contributors = await pool.query(
      `SELECT
         users.id,
         users.username,
         COUNT(images.id) FILTER (
           WHERE LOWER(BTRIM(COALESCE(images.status, ''))) IN ('approved', 'published', 'live')
         )::int AS live_asset_count
       FROM users
       LEFT JOIN images ON images.uploaded_by = users.id
       WHERE LOWER(BTRIM(COALESCE(users.role, ''))) = 'contributor'
         AND LOWER(BTRIM(COALESCE(users.status, ''))) = 'active'
         AND NULLIF(BTRIM(users.username), '') IS NOT NULL
       GROUP BY users.id, users.username
       ORDER BY LOWER(users.username), users.id`
    );
    return res.json(contributors.rows);
  } catch (err) {
    console.error("Failed to load active promotion contributors", err);
    return res.status(500).json({ error: "Failed to load active contributors." });
  }
});

app.get("/admin/promotions/newsletter-recipients", verifyAdmin, async (req, res) => {
  try {
    const audience = String(req.query.audience || "all").trim().toLowerCase();
    if (!NEWSLETTER_AUDIENCES.has(audience)) {
      return res.status(400).json({ error: "Choose a valid newsletter audience." });
    }
    const recipients = await findNewsletterRecipients(pool, audience, { search: req.query.search || "" });
    return res.json(recipients);
  } catch (error) {
    console.error("Failed to search newsletter recipients", error);
    return res.status(500).json({ error: "Failed to search newsletter recipients." });
  }
});

const loadLivePromotionalBanners = async () => {
  const result = await pool.query(
    `SELECT id, name, placement, status, metadata
     FROM marketing_banners
     WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'active'
       AND NULLIF(BTRIM(metadata->>'icon_filename'), '') IS NOT NULL
       AND COALESCE(metadata->>'start_date', '0001-01-01') <= TO_CHAR(
         (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date,
         'YYYY-MM-DD'
       )
       AND (
         NULLIF(metadata->>'end_date', '') IS NULL
         OR metadata->>'end_date' >= TO_CHAR(
           (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date,
           'YYYY-MM-DD'
         )
       )
     ORDER BY created_at DESC, id DESC`
  );
  const banners = assignPromotionalBannerSlugs(result.rows);
  return banners.map((banner) => ({
    id: banner.id,
    name: banner.name,
    placement: banner.placement,
    slug: banner.slug,
    metadata: banner.metadata,
    icon_url: `/public/promotional-banners/${encodeURIComponent(banner.slug)}/icon`
  }));
};

app.get("/public/promotional-banners", async (_req, res) => {
  try {
    return res.json({ banners: await loadLivePromotionalBanners() });
  } catch (error) {
    console.error("Failed to load public promotional banners", error);
    return res.status(500).json({ error: "Failed to load promotional banners." });
  }
});

app.get("/public/promotional-banners/:slug/icon", async (req, res) => {
  try {
    const slug = String(req.params.slug || "");
    const banner = (await loadLivePromotionalBanners()).find((item) => item.slug === slug);
    if (!banner) return res.status(404).json({ error: "Promotional banner not found." });

    const metadata = typeof banner.metadata === "string" ? JSON.parse(banner.metadata) : banner.metadata || {};
    const filename = String(metadata.icon_filename || "");
    if (!filename || getPromotionalBannerIconFilename(filename) !== filename) {
      return res.status(404).json({ error: "Promotional banner icon not found." });
    }

    const iconDirectory = path.resolve(
      assetThumbnails.getThumbnailStorageRoot(),
      PROMOTIONAL_BANNER_ICON_FOLDER
    );
    const iconPath = path.resolve(iconDirectory, filename);
    if (path.dirname(iconPath) !== iconDirectory) {
      return res.status(404).json({ error: "Promotional banner icon not found." });
    }
    const iconStats = await fs.promises.stat(iconPath);
    if (!iconStats.isFile()) return res.status(404).json({ error: "Promotional banner icon not found." });

    const contentTypes = {
      ".avif": "image/avif",
      ".gif": "image/gif",
      ".jpeg": "image/jpeg",
      ".jpg": "image/jpeg",
      ".png": "image/png",
      ".svg": "image/svg+xml",
      ".tif": "image/tiff",
      ".tiff": "image/tiff",
      ".webp": "image/webp"
    };
    res.set("Content-Type", contentTypes[path.extname(filename).toLowerCase()] || "application/octet-stream");
    res.set("Content-Disposition", "inline");
    res.set("Cache-Control", "public, max-age=300");
    res.set("X-Content-Type-Options", "nosniff");
    return res.sendFile(iconPath);
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({ error: "Promotional banner icon not found." });
    }
    console.error("Failed to load public promotional banner icon", error);
    return res.status(500).json({ error: "Failed to load promotional banner icon." });
  }
});

app.get("/public/promotional-banners/:slug", async (req, res) => {
  try {
    const banner = (await loadLivePromotionalBanners()).find((item) => item.slug === String(req.params.slug || ""));
    if (!banner) return res.status(404).json({ error: "Promotional banner not found." });
    const metadata = typeof banner.metadata === "string" ? JSON.parse(banner.metadata) : banner.metadata || {};
    const selectedAssetIds = Array.isArray(metadata.selected_asset_ids)
      ? metadata.selected_asset_ids.filter((id) => Number.isSafeInteger(Number(id)) && Number(id) > 0).map(Number)
      : [];
    const assetsResult = selectedAssetIds.length > 0
      ? await pool.query(
        `SELECT images.*, users.username
         FROM images
         LEFT JOIN users ON users.id = images.uploaded_by
         WHERE images.id = ANY($1::int[])
           AND LOWER(BTRIM(COALESCE(images.status, ''))) IN ('approved', 'published', 'live')
         ORDER BY ARRAY_POSITION($1::int[], images.id)`,
        [selectedAssetIds]
      )
      : { rows: [] };
    return res.json({ banner: { ...banner, assets: sanitizePublicAssets(assetsResult.rows) } });
  } catch (error) {
    console.error("Failed to load public promotional banner", error);
    return res.status(500).json({ error: "Failed to load promotional banner." });
  }
});

app.post(
  "/admin/promotions/banners",
  verifyAdmin,
  handlePromotionalBannerIconUpload,
  async (req, res) => {
    const validation = validatePromotionalBanner(req.body || {});
    if (validation.error) return res.status(400).json({ error: validation.error });
    const selectedAssets = parsePromotionalBannerAssetIds(req.body?.selected_asset_ids);
    if (selectedAssets.error) return res.status(400).json({ error: selectedAssets.error });
    const bannerId = req.body?.id === undefined ? null : Number(req.body.id);
    if (bannerId !== null && (!Number.isSafeInteger(bannerId) || bannerId <= 0)) {
      return res.status(400).json({ error: "Choose a valid banner to update." });
    }
    if (!req.file && bannerId === null) {
      return res.status(400).json({ error: "Choose an icon for the promotional banner." });
    }

    let iconPath = null;
    let temporaryIconPath = null;
    let replacedIconBackup = null;
    let createdIconFile = false;
    let client;
    let transactionStarted = false;
    let currentBanner;
    try {
      const { name, placement, status, metadata } = validation.value;
      metadata.selected_asset_ids = selectedAssets.value;
      const thumbnailRoot = assetThumbnails.getThumbnailStorageRoot();
      const iconDirectory = path.join(thumbnailRoot, PROMOTIONAL_BANNER_ICON_FOLDER);
      await fs.promises.mkdir(iconDirectory, { recursive: true });

      client = await pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;
      if (bannerId !== null) {
        const existing = await client.query(
          "SELECT * FROM marketing_banners WHERE id = $1 FOR UPDATE",
          [bannerId]
        );
        currentBanner = existing.rows[0];
        if (!currentBanner) {
          await client.query("ROLLBACK");
          transactionStarted = false;
          return res.status(404).json({ error: "Promotional banner was not found." });
        }
      }
      if (selectedAssets.value.length > 0) {
        const selectedAssetsResult = await client.query(
          `SELECT id
           FROM images
           WHERE id = ANY($1::int[])
             AND LOWER(BTRIM(COALESCE(status, ''))) = 'approved'`,
          [selectedAssets.value]
        );
        if (selectedAssetsResult.rows.length !== selectedAssets.value.length) {
          await client.query("ROLLBACK");
          transactionStarted = false;
          if (iconPath) {
            await fs.promises.unlink(iconPath).catch((cleanupError) => {
              if (cleanupError.code !== "ENOENT") {
                console.error("Failed to remove a promotional banner icon after asset validation failure", cleanupError);
              }
            });
            iconPath = null;
          }
          return res.status(400).json({ error: "One or more selected assets are no longer live." });
        }
      }

      const currentMetadata = typeof currentBanner?.metadata === "string"
        ? JSON.parse(currentBanner.metadata)
        : currentBanner?.metadata || {};
      let oldIconFilename = currentMetadata.icon_filename || null;
      if (req.file) {
        const iconBuffer = await createPromotionalBannerIcon(req.file.buffer);
        const iconFilename = getPromotionalBannerIconFilename(req.file.originalname);
        iconPath = path.join(iconDirectory, iconFilename);
        const replacesCurrentIcon = bannerId !== null && oldIconFilename === iconFilename;
        if (replacesCurrentIcon) {
          try {
            replacedIconBackup = await fs.promises.readFile(iconPath);
            temporaryIconPath = `${iconPath}.${crypto.randomUUID()}.tmp`;
            await fs.promises.writeFile(temporaryIconPath, iconBuffer, { flag: "wx" });
            await fs.promises.rename(temporaryIconPath, iconPath);
            temporaryIconPath = null;
            createdIconFile = Boolean(replacedIconBackup);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
            await fs.promises.writeFile(iconPath, iconBuffer, { flag: "wx" });
            replacedIconBackup = null;
            createdIconFile = true;
          }
        } else {
          await fs.promises.writeFile(iconPath, iconBuffer, { flag: "wx" });
          createdIconFile = true;
        }
        metadata.icon_filename = iconFilename;
      } else {
        metadata.icon_filename = oldIconFilename;
      }
      const result = bannerId === null
        ? await client.query(
          `INSERT INTO marketing_banners (name, placement, status, metadata)
           VALUES ($1, $2, $3, $4::jsonb)
           RETURNING *`,
          [name, placement, status, JSON.stringify(metadata)]
        )
        : await client.query(
          `UPDATE marketing_banners
           SET name = $1, placement = $2, status = $3, metadata = $4::jsonb, updated_at = now()
           WHERE id = $5
           RETURNING *`,
          [name, placement, status, JSON.stringify({ ...currentMetadata, ...metadata }), bannerId]
        );
      const banner = result.rows[0];
      await client.query(
        `INSERT INTO promotion_activity_logs (action, details, actor_id, metadata)
         VALUES ($1, $2, $3, $4)`,
        [
          bannerId === null ? "banner_created" : "banner_updated",
          `${bannerId === null ? "Created" : "Updated"} banner ${name}`,
          req.user?.id || null,
          JSON.stringify({ resourceId: banner.id })
        ]
      );
      await recordBusinessEvent(client, "ADMIN_ACTION", {
        userId: req.user?.id,
        userRole: "admin",
        description: `${bannerId === null ? "Created" : "Updated"} banner ${name}`,
        metadata: { action: bannerId === null ? "banner_created" : "banner_updated", resourceId: banner.id }
      });
      await client.query("COMMIT");
      transactionStarted = false;
      if (bannerId !== null && oldIconFilename && oldIconFilename !== metadata.icon_filename) {
        await fs.promises.unlink(path.join(iconDirectory, oldIconFilename)).catch((cleanupError) => {
          if (cleanupError.code !== "ENOENT") {
            console.error("Failed to remove replaced promotional banner icon", cleanupError);
          }
        });
      }
      return res.json(banner);
    } catch (error) {
      if (transactionStarted && client) {
        await client.query("ROLLBACK").catch((rollbackError) => {
          console.error("Failed to roll back promotional banner creation", rollbackError);
        });
      }
      if (iconPath) {
        if (replacedIconBackup) {
          await fs.promises.writeFile(iconPath, replacedIconBackup).catch((cleanupError) => {
            console.error("Failed to restore a promotional banner icon after save failure", cleanupError);
          });
        } else if (createdIconFile) {
          await fs.promises.unlink(iconPath).catch((cleanupError) => {
            if (cleanupError.code !== "ENOENT") {
              console.error("Failed to remove a promotional banner icon after save failure", cleanupError);
            }
          });
        }
      }
      if (temporaryIconPath) {
        await fs.promises.unlink(temporaryIconPath).catch((cleanupError) => {
          if (cleanupError.code !== "ENOENT") {
            console.error("Failed to remove temporary promotional banner icon", cleanupError);
          }
        });
      }
      console.error("Failed to save promotional banner", error);
      if (error.code === "INVALID_PROMOTIONAL_BANNER_ICON" || error.code === "INVALID_PROMOTIONAL_BANNER_ICON_FILENAME") {
        return res.status(400).json({ error: error.message });
      }
      if (error.code === "EEXIST") {
        return res.status(409).json({ error: "A banner icon with this filename already exists. Rename the file or edit its existing banner." });
      }
      const storageUnavailable = error.code === "THUMBNAIL_STORAGE_DISCONNECTED"
        || /THUMBNAIL_STORAGE_PATH|thumbnail volume is not mounted/i.test(error.message || "");
      return res.status(storageUnavailable ? 503 : 500).json({
        error: storageUnavailable
          ? "Promotional banner icon storage is unavailable. Check the configured thumbnail storage."
          : "Failed to save promotional banner."
      });
    } finally {
      client?.release();
    }
  }
);

app.post(
  "/admin/promotions/newsletter-attachments",
  verifyAdmin,
  handleNewsletterAttachmentUpload,
  async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ error: "Choose at least one newsletter attachment." });
    }
    if (files.reduce((total, file) => total + file.size, 0) > 20 * 1024 * 1024) {
      return res.status(413).json({ error: "Newsletter attachments must total 20 MB or less." });
    }

    let directory;
    const savedPaths = [];
    try {
      directory = getNewsletterAttachmentDirectory();
      await fs.promises.mkdir(directory, { recursive: true });
      const attachments = [];
      for (const file of files) {
        const suppliedName = String(file.originalname || "attachment").split(/[\\/]/).pop();
        const name = suppliedName
          .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_")
          .trim()
          .slice(0, 180) || "attachment";
        const extension = path.extname(name).toLowerCase();
        const filename = `${crypto.randomUUID()}${extension}`;
        const filePath = path.resolve(directory, filename);
        if (path.dirname(filePath) !== path.resolve(directory)) {
          return res.status(400).json({ error: "Invalid newsletter attachment filename." });
        }
        await fs.promises.writeFile(filePath, file.buffer, { flag: "wx" });
        savedPaths.push(filePath);
        const contentType = getNewsletterAttachmentContentType(filename);
        attachments.push({
          filename,
          name,
          size: file.size,
          contentType,
          inline: contentType.startsWith("image/"),
          ...(contentType.startsWith("image/")
            ? { cid: `newsletter-${path.basename(filename, extension)}@newsletter.gfxunlimit` }
            : {})
        });
      }
      return res.json({ attachments });
    } catch (error) {
      await Promise.all(savedPaths.map((filePath) => fs.promises.unlink(filePath).catch((cleanupError) => {
        if (cleanupError.code !== "ENOENT") {
          console.error("Failed to remove a partial newsletter attachment upload", cleanupError);
        }
      })));
      console.error("Failed to save newsletter attachments", error);
      const storageUnavailable = error.code === "THUMBNAIL_STORAGE_DISCONNECTED"
        || /THUMBNAIL_STORAGE_PATH|thumbnail volume is not mounted/i.test(error.message || "");
      return res.status(storageUnavailable ? 503 : 500).json({
        error: storageUnavailable
          ? "Newsletter attachment storage is unavailable. Check the configured thumbnail storage."
          : "Failed to save newsletter attachments."
      });
    }
  }
);

app.get("/admin/promotions/newsletter-attachments/:filename", verifyAdmin, async (req, res) => {
  const filename = String(req.params.filename || "");
  if (!isNewsletterAttachmentFilename(filename)) {
    return res.status(400).json({ error: "Invalid newsletter attachment filename." });
  }
  const contentType = getNewsletterAttachmentContentType(filename);
  if (!contentType.startsWith("image/")) {
    return res.status(400).json({ error: "Only newsletter images can be previewed." });
  }
  try {
    const directory = path.resolve(getNewsletterAttachmentDirectory());
    const filePath = path.resolve(directory, filename);
    if (path.dirname(filePath) !== directory) {
      return res.status(400).json({ error: "Invalid newsletter attachment filename." });
    }
    const stats = await fs.promises.lstat(filePath);
    if (!stats.isFile()) {
      return res.status(404).json({ error: "Newsletter image not found." });
    }
    res.set("Content-Type", contentType);
    res.set("Content-Disposition", "inline");
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    return res.sendFile(filePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({ error: "Newsletter image not found." });
    }
    console.error("Failed to load newsletter image preview", error);
    return res.status(500).json({ error: "Failed to load newsletter image preview." });
  }
});

app.post("/admin/promotions/applications/:applicationId/withdraw", verifyAdmin, async (req, res) => {
  try {
    const applicationId = Number(req.params.applicationId);
    if (!Number.isInteger(applicationId) || applicationId <= 0) {
      return res.status(400).json({ error: "Invalid Contributor Offer application." });
    }

    const result = await pool.query(
      `UPDATE contributor_offer_applications
       SET status = 'withdrawn'
       WHERE id = $1
       RETURNING id, offer_id, contributor_id, status, created_at`,
      [applicationId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Contributor Offer application not found." });
    }
    return res.json({ application: result.rows[0] });
  } catch (error) {
    console.error("Failed to withdraw Contributor Offer application", error);
    return res.status(500).json({ error: "Failed to withdraw Contributor Offer application." });
  }
});

registerContributorOfferBenefitRoutes(app, pool, verifyAdmin);

app.get("/admin/promotions/coupon-analytics", verifyAdmin, async (_req, res) => {
  try {
    const settingsResult = await pool.query(
      "SELECT default_currency, custom_currency_rows, exchange_rate FROM pricing_settings ORDER BY id DESC LIMIT 1"
    );
    const settings = settingsResult.rows[0] || {};
    let customCurrencyRows = settings.custom_currency_rows || [];
    if (typeof customCurrencyRows === "string") {
      try {
        customCurrencyRows = JSON.parse(customCurrencyRows);
      } catch (error) {
        console.error("Invalid configured currency rows", error);
        return res.status(500).json({ error: "Configured website currencies are invalid." });
      }
    }
    if (!Array.isArray(customCurrencyRows)) {
      return res.status(500).json({ error: "Configured website currencies are invalid." });
    }

    const subscriptionPlansResult = await pool.query(
      `SELECT pricing
       FROM subscription_plans
       WHERE active = TRUE
         AND (
           plan_settings->>'duration' IS DISTINCT FROM 'limited'
           OR (
             (plan_settings->>'start_date' IS NULL OR (plan_settings->>'start_date')::date <= CURRENT_DATE)
             AND (plan_settings->>'end_date' IS NULL OR (plan_settings->>'end_date')::date >= CURRENT_DATE)
           )
         )`
    );
    const subscriptionCurrencies = subscriptionPlansResult.rows.flatMap((row) => {
      let pricing = row.pricing || {};
      if (typeof pricing === "string") pricing = JSON.parse(pricing);
      let currencyPrices = pricing.currency_prices || {};
      if (typeof currencyPrices === "string") currencyPrices = JSON.parse(currencyPrices);
      return [
        String(pricing.currency || "").trim().toUpperCase(),
        ...Object.keys(currencyPrices).map((currency) => currency.trim().toUpperCase())
      ];
    });
    const currencies = [...new Set([
      "INR",
      "USD",
      "EUR",
      String(settings.default_currency || "").trim().toUpperCase(),
      ...customCurrencyRows.map((row) => String(row?.code || row?.currency || "").trim().toUpperCase()),
      ...subscriptionCurrencies
    ].filter((currency) => /^[A-Z]{3}$/.test(currency)))];

    const axios = require("axios");
    let normalizedRates = { INR: 1 };
    let ratesWarning = "";
    try {
      const ratesResponse = await axios.get(
        "https://api.exchangerate-api.com/v4/latest/INR",
        { timeout: 10000 }
      );
      const rates = ratesResponse.data?.rates;
      if (!rates || typeof rates !== "object" || Array.isArray(rates)) {
        throw new Error("Currency exchange rates response was invalid.");
      }
      normalizedRates = { ...rates, INR: 1 };
    } catch (error) {
      console.error("Failed to load live exchange rates for coupon analytics", error);
      ratesWarning = "Live exchange rates are unavailable; using configured rates where available.";
    }
    const configuredInrPerUsd = Number(settings.exchange_rate);
    if (!Number(normalizedRates.USD) && Number.isFinite(configuredInrPerUsd) && configuredInrPerUsd > 0) {
      normalizedRates.USD = 1 / configuredInrPerUsd;
    }
    const supportedCurrencies = currencies.filter((currency) => Number(normalizedRates[currency]) > 0);
    if (!ratesWarning && supportedCurrencies.length < currencies.length) {
      ratesWarning = "Some configured currencies do not have an available exchange rate.";
    }

    const redemptionRows = await pool.query(
      `WITH calendar AS (
         SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date AS today
       ), bounds AS (
         SELECT
           today,
           today - 1 AS yesterday,
           today - 6 AS last_7_days_start,
           today - 29 AS last_30_days_start,
           today - 30 AS previous_30_days_end,
           today - 59 AS previous_30_days_start,
           date_trunc('month', today::timestamp)::date AS current_month_start,
           date_trunc('quarter', today::timestamp)::date AS current_quarter_start,
           CASE
             WHEN EXTRACT(MONTH FROM today) >= 4
               THEN make_date(EXTRACT(YEAR FROM today)::int, 4, 1)
             ELSE make_date(EXTRACT(YEAR FROM today)::int - 1, 4, 1)
           END AS current_financial_year_start
         FROM calendar
       ), redemptions AS (
         SELECT
           (redemption.redeemed_at AT TIME ZONE 'Asia/Kolkata')::date AS redeemed_date,
           redemption.amount,
           COALESCE(
             NULLIF(UPPER(BTRIM(orders.currency)), ''),
             NULLIF(UPPER(BTRIM(settings.default_currency)), ''),
             'INR'
           ) AS currency
         FROM coupon_redemptions redemption
         LEFT JOIN orders ON orders.id::text = redemption.metadata->>'orderId'
         LEFT JOIN (SELECT default_currency FROM pricing_settings ORDER BY id DESC LIMIT 1) settings ON TRUE
       )
       SELECT
         redemptions.currency,
         COUNT(*)::int AS lifetime_uses,
         COALESCE(SUM(amount), 0) AS lifetime_revenue,
         COUNT(*) FILTER (WHERE redeemed_date = today)::int AS today_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date = today), 0) AS today_revenue,
         COUNT(*) FILTER (WHERE redeemed_date = yesterday)::int AS yesterday_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date = yesterday), 0) AS yesterday_revenue,
         COUNT(*) FILTER (WHERE redeemed_date BETWEEN last_7_days_start AND today)::int AS last_7_days_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date BETWEEN last_7_days_start AND today), 0) AS last_7_days_revenue,
         COUNT(*) FILTER (WHERE redeemed_date BETWEEN last_30_days_start AND today)::int AS last_30_days_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date BETWEEN last_30_days_start AND today), 0) AS last_30_days_revenue,
         COUNT(*) FILTER (WHERE redeemed_date BETWEEN previous_30_days_start AND previous_30_days_end)::int AS previous_30_days_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date BETWEEN previous_30_days_start AND previous_30_days_end), 0) AS previous_30_days_revenue,
         COUNT(*) FILTER (WHERE redeemed_date >= current_month_start AND redeemed_date <= today)::int AS current_month_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_month_start AND redeemed_date <= today), 0) AS current_month_revenue,
         COUNT(*) FILTER (WHERE redeemed_date >= current_quarter_start AND redeemed_date <= today)::int AS current_quarter_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_quarter_start AND redeemed_date <= today), 0) AS current_quarter_revenue,
         COUNT(*) FILTER (WHERE redeemed_date >= current_quarter_start - INTERVAL '3 months' AND redeemed_date < current_quarter_start)::int AS last_quarter_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_quarter_start - INTERVAL '3 months' AND redeemed_date < current_quarter_start), 0) AS last_quarter_revenue,
         COUNT(*) FILTER (WHERE redeemed_date >= current_financial_year_start AND redeemed_date <= today)::int AS current_financial_year_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_financial_year_start AND redeemed_date <= today), 0) AS current_financial_year_revenue,
         COUNT(*) FILTER (WHERE redeemed_date >= current_financial_year_start - INTERVAL '1 year' AND redeemed_date < current_financial_year_start)::int AS last_financial_year_uses,
         COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_financial_year_start - INTERVAL '1 year' AND redeemed_date < current_financial_year_start), 0) AS last_financial_year_revenue,
         COALESCE((
           SELECT jsonb_agg(
             jsonb_build_object('date', daily.redeemed_date::text, 'uses', daily.uses, 'revenue', daily.revenue)
             ORDER BY daily.redeemed_date
           )
           FROM (
             SELECT redeemed_date, COUNT(*)::int AS uses, COALESCE(SUM(amount), 0) AS revenue
             FROM redemptions daily
             CROSS JOIN bounds daily_bounds
             WHERE daily.currency = redemptions.currency
               AND daily.redeemed_date BETWEEN daily_bounds.last_30_days_start AND daily_bounds.today
             GROUP BY redeemed_date
           ) daily
         ), '[]'::jsonb) AS daily_series
       FROM redemptions
       CROSS JOIN bounds
       GROUP BY redemptions.currency`
    );

    const topCouponRows = await pool.query(
      `SELECT
         coupons.id,
         coupons.name,
         coupons.code,
         coupons.start_at::text AS start_at,
         coupons.end_at::text AS end_at,
         COALESCE(
           NULLIF(UPPER(BTRIM(orders.currency)), ''),
           NULLIF(UPPER(BTRIM(settings.default_currency)), ''),
           'INR'
         ) AS currency,
         COUNT(redemptions.id)::int AS uses,
         COALESCE(SUM(redemptions.amount), 0) AS revenue,
         MAX((redemptions.redeemed_at AT TIME ZONE 'Asia/Kolkata')::date)::text AS last_used_date
       FROM coupon_codes coupons
       LEFT JOIN coupon_redemptions redemptions ON redemptions.coupon_id = coupons.id
       LEFT JOIN orders ON orders.id::text = redemptions.metadata->>'orderId'
       LEFT JOIN (SELECT default_currency FROM pricing_settings ORDER BY id DESC LIMIT 1) settings ON TRUE
       GROUP BY coupons.id, coupons.name, coupons.code, coupons.start_at, coupons.end_at,
         COALESCE(
           NULLIF(UPPER(BTRIM(orders.currency)), ''),
           NULLIF(UPPER(BTRIM(settings.default_currency)), ''),
           'INR'
         )
       ORDER BY coupons.id`
    );

    const topCouponsById = new Map();
    topCouponRows.rows.forEach((row) => {
      const coupon = topCouponsById.get(row.id) || {
        id: row.id,
        name: row.name || row.code || "Unnamed coupon",
        code: row.code || "",
        start_at: row.start_at,
        end_at: row.end_at,
        last_used_date: row.last_used_date,
        uses: 0,
        revenue_by_currency: {}
      };
      coupon.uses += Number(row.uses || 0);
      coupon.revenue_by_currency[row.currency] = Number(row.revenue || 0);
      if (row.last_used_date && (!coupon.last_used_date || row.last_used_date > coupon.last_used_date)) {
        coupon.last_used_date = row.last_used_date;
      }
      topCouponsById.set(row.id, coupon);
    });
    const topCoupons = [...topCouponsById.values()]
      .sort((left, right) => right.uses - left.uses || left.name.localeCompare(right.name));

    const analytics = {
      lifetime: { uses: 0, revenue_by_currency: {} },
      today: { uses: 0, revenue_by_currency: {} },
      yesterday: { uses: 0, revenue_by_currency: {} },
      last_7_days: { uses: 0, revenue_by_currency: {} },
      last_30_days: { uses: 0, revenue_by_currency: {} },
      previous_30_days: { uses: 0, revenue_by_currency: {} },
      current_month: { uses: 0, revenue_by_currency: {} },
      current_quarter: { uses: 0, revenue_by_currency: {} },
      last_quarter: { uses: 0, revenue_by_currency: {} },
      current_financial_year: { uses: 0, revenue_by_currency: {} },
      last_financial_year: { uses: 0, revenue_by_currency: {} }
    };
    const periods = [
      ["lifetime", "lifetime"],
      ["today", "today"],
      ["yesterday", "yesterday"],
      ["last_7_days", "last_7_days"],
      ["last_30_days", "last_30_days"],
      ["previous_30_days", "previous_30_days"],
      ["current_month", "current_month"],
      ["current_quarter", "current_quarter"],
      ["last_quarter", "last_quarter"],
      ["current_financial_year", "current_financial_year"],
      ["last_financial_year", "last_financial_year"]
    ];
    const dailySeriesByDate = new Map();
    redemptionRows.rows.forEach((row) => {
      periods.forEach(([period, field]) => {
        analytics[period].uses += Number(row[`${field}_uses`] || 0);
        analytics[period].revenue_by_currency[row.currency] = Number(row[`${field}_revenue`] || 0);
      });
      const dailySeries = Array.isArray(row.daily_series) ? row.daily_series : [];
      dailySeries.forEach((day) => {
        const daily = dailySeriesByDate.get(day.date) || { date: day.date, uses: 0, revenue_by_currency: {} };
        daily.uses += Number(day.uses || 0);
        daily.revenue_by_currency[row.currency] = Number(day.revenue || 0);
        dailySeriesByDate.set(day.date, daily);
      });
    });

    const dailySeries = [...dailySeriesByDate.values()].sort((left, right) => left.date.localeCompare(right.date));
    const availableCurrencies = [...new Set([
      ...supportedCurrencies,
      ...redemptionRows.rows.map((row) => row.currency)
    ])];
    return res.json({
      currencies: availableCurrencies,
      rates: normalizedRates,
      rates_warning: ratesWarning,
      analytics,
      daily_series: dailySeries,
      top_coupons: topCoupons
    });
  } catch (error) {
    console.error("Failed to load coupon revenue analytics", error);
    return res.status(500).json({ error: "Failed to load coupon revenue analytics." });
  }
});

app.get("/admin/promotions", verifyAdmin, async (req, res) => {
  try {
    await syncFlashSaleStatuses();
    await syncContributorOfferStatuses();
    await syncContributorOfferApplicationStatuses();
    const dashboard = {
      active_campaigns: (await pool.query("SELECT COUNT(*)::int AS count FROM marketing_campaigns WHERE status = 'active'")) .rows[0].count,
      scheduled_campaigns: (await pool.query("SELECT COUNT(*)::int AS count FROM marketing_campaigns WHERE status = 'scheduled'")) .rows[0].count,
      expired_campaigns: (await pool.query("SELECT COUNT(*)::int AS count FROM marketing_campaigns WHERE status = 'expired'")) .rows[0].count,
      ...((await pool.query(
        `SELECT
           COUNT(*) FILTER (
             WHERE LOWER(BTRIM(COALESCE(status, 'active'))) = 'active'
               AND (start_at IS NULL OR start_at <= CURRENT_DATE)
               AND (end_at IS NULL OR end_at >= CURRENT_DATE)
           )::int AS active_coupons,
           COUNT(*) FILTER (
             WHERE LOWER(BTRIM(COALESCE(status, 'active'))) = 'active'
               AND start_at > CURRENT_DATE
           )::int AS scheduled_coupons,
           COUNT(*) FILTER (
             WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'expired'
                OR (
                  LOWER(BTRIM(COALESCE(status, 'active'))) = 'active'
                  AND end_at < CURRENT_DATE
                )
           )::int AS expired_coupons,
           COUNT(*) FILTER (
             WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'disabled'
           )::int AS disabled_coupons,
           COUNT(*) FILTER (
             WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'archived'
           )::int AS archived_coupons
         FROM coupon_codes`
      )).rows[0]),
      coupons_created: (await pool.query("SELECT COUNT(*)::int AS count FROM coupon_codes")) .rows[0].count,
      coupons_redeemed: (await pool.query("SELECT COUNT(*)::int AS count FROM coupon_redemptions")) .rows[0].count,
      revenue_generated: Number((await pool.query("SELECT COALESCE(SUM(amount), 0) AS total FROM coupon_redemptions")).rows[0].total || 0),
      revenue_discounted: Number((await pool.query("SELECT COALESCE(SUM(discount_value), 0) AS total FROM coupon_codes")).rows[0].total || 0),
      average_discount: Number((await pool.query("SELECT COALESCE(AVG(discount_value), 0) AS avg_value FROM coupon_codes WHERE discount_type = 'percentage' OR discount_type = 'flat'")).rows[0].avg_value || 0),
      gift_cards_sold: (await pool.query("SELECT COUNT(*)::int AS count FROM gift_cards")) .rows[0].count,
      referral_revenue: Number((await pool.query("SELECT COALESCE(SUM(CASE WHEN metadata->>'reward' IS NOT NULL THEN CAST(metadata->>'reward' AS NUMERIC) ELSE 0 END), 0) AS total FROM referral_rewards")).rows[0].total || 0),
      loyalty_members: (await pool.query("SELECT COUNT(*)::int AS count FROM loyalty_points")) .rows[0].count,
      flash_sales: (await pool.query("SELECT COUNT(*)::int AS count FROM flash_sales")) .rows[0].count,
      active_banners: (await pool.query("SELECT COUNT(*)::int AS count FROM marketing_banners WHERE status = 'active'")) .rows[0].count,
      newsletter_campaigns: (await pool.query("SELECT COUNT(*)::int AS count FROM promotion_email_campaigns")) .rows[0].count,
      conversion_rate: 0,
      email_open_rate: 0,
      email_click_rate: 0,
      coupon_redemption_rate: (await pool.query("SELECT CASE WHEN COUNT(*) = 0 THEN 0 ELSE ROUND((SELECT COUNT(*) FROM coupon_redemptions)::numeric / COUNT(*) * 100, 2) END AS rate FROM coupon_codes")).rows[0].rate || 0
    };

    const [coupons, campaigns, flashSales, referrals, loyalty, giftCards, bundles, newsletters, banners, popups, announcements, pushNotifications, automations, activityLogs, contributorApplications, couponAnalytics] = await Promise.all([
      pool.query(
        `SELECT coupon_codes.*,
                coupon_codes.start_at::text AS coupon_start_at,
                coupon_codes.end_at::text AS coupon_end_at
         FROM coupon_codes
         ORDER BY created_at DESC`
      ),
      pool.query("SELECT * FROM marketing_campaigns ORDER BY created_at DESC"),
      pool.query(
        `SELECT sales.id, sales.name, sales.discount_rule, sales.status,
                sales.start_date::text AS start_date, sales.end_date::text AS end_date,
                sales.featured_placement, sales.metadata, sales.created_at, sales.updated_at,
                COALESCE(usage.applications, 0)::int AS applications,
                COALESCE(usage.users_used, 0)::int AS users_used,
                COALESCE(usage.assets_downloaded, 0)::int AS assets_downloaded,
                COALESCE(user_usage.details, '[]'::jsonb) AS usage_details
         FROM flash_sales sales
         LEFT JOIN (
           SELECT orders.flash_sale_id,
                  COUNT(DISTINCT orders.id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS applications,
                  COUNT(DISTINCT orders.customer_id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS users_used,
                  COUNT(downloads.id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS assets_downloaded
           FROM orders
           LEFT JOIN downloads ON downloads.order_id = orders.id
           WHERE orders.flash_sale_id IS NOT NULL
           GROUP BY orders.flash_sale_id
         ) usage ON usage.flash_sale_id = sales.id
         LEFT JOIN LATERAL (
           SELECT COALESCE(
             jsonb_agg(
               jsonb_build_object(
                 'user_id', user_summary.customer_id,
                 'username', users.username,
                 'full_name', COALESCE(NULLIF(users.full_name, ''), NULLIF(user_summary.customer_name, ''), ''),
                 'email', users.email,
                 'uses', user_summary.uses,
                 'assets_downloaded', user_summary.assets_downloaded
               )
               ORDER BY user_summary.uses DESC, users.username, user_summary.customer_id
             ),
             '[]'::jsonb
           ) AS details
           FROM (
             SELECT orders.customer_id,
                    MAX(orders.customer_name) AS customer_name,
                    COUNT(DISTINCT orders.id)::int AS uses,
                    COUNT(DISTINCT downloads.id)::int AS assets_downloaded
             FROM orders
             LEFT JOIN downloads ON downloads.order_id = orders.id
             WHERE orders.flash_sale_id = sales.id
               AND orders.customer_id IS NOT NULL
               AND LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
               AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
             GROUP BY orders.customer_id
           ) user_summary
           LEFT JOIN users ON users.id = user_summary.customer_id
         ) user_usage ON TRUE
         ORDER BY sales.created_at DESC`
      ),
      pool.query("SELECT * FROM referral_programs ORDER BY created_at DESC"),
      pool.query("SELECT * FROM loyalty_programs ORDER BY created_at DESC"),
      pool.query("SELECT * FROM gift_cards ORDER BY created_at DESC"),
      pool.query(
        `SELECT bundles.*,
                COALESCE(usage.applications, 0)::int AS applications,
                COALESCE(usage.users_used, 0)::int AS users_used,
                COALESCE(usage.assets_downloaded, 0)::int AS assets_downloaded,
                COALESCE(user_usage.details, '[]'::jsonb) AS usage_details
         FROM bundle_offers bundles
         LEFT JOIN (
           SELECT orders.bundle_offer_id,
                  COUNT(DISTINCT orders.id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS applications,
                  COUNT(DISTINCT orders.customer_id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS users_used,
                  COUNT(downloads.id) FILTER (
                    WHERE LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
                      AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
                  )::int AS assets_downloaded
           FROM orders
           LEFT JOIN downloads ON downloads.order_id = orders.id
           WHERE orders.bundle_offer_id IS NOT NULL
           GROUP BY orders.bundle_offer_id
         ) usage ON usage.bundle_offer_id = bundles.id
         LEFT JOIN LATERAL (
           SELECT COALESCE(
             jsonb_agg(
               jsonb_build_object(
                 'user_id', user_summary.customer_id,
                 'username', users.username,
                 'full_name', COALESCE(NULLIF(users.full_name, ''), NULLIF(user_summary.customer_name, ''), ''),
                 'email', users.email,
                 'uses', user_summary.uses,
                 'assets_downloaded', user_summary.assets_downloaded
               )
               ORDER BY user_summary.uses DESC, users.username, user_summary.customer_id
             ),
             '[]'::jsonb
           ) AS details
           FROM (
             SELECT orders.customer_id,
                    MAX(orders.customer_name) AS customer_name,
                    COUNT(DISTINCT orders.id)::int AS uses,
                    COUNT(DISTINCT downloads.id)::int AS assets_downloaded
             FROM orders
             LEFT JOIN downloads ON downloads.order_id = orders.id
             WHERE orders.bundle_offer_id = bundles.id
               AND orders.customer_id IS NOT NULL
               AND LOWER(COALESCE(orders.payment_status, '')) IN ('paid', 'completed')
               AND LOWER(COALESCE(orders.order_status, '')) IN ('paid', 'completed')
             GROUP BY orders.customer_id
           ) user_summary
           LEFT JOIN users ON users.id = user_summary.customer_id
         ) user_usage ON TRUE
         ORDER BY bundles.created_at DESC`
      ),
      pool.query(
        `SELECT campaigns.*,
                COALESCE(email_stats.queued_recipients, 0)::int AS queued_recipients,
                COALESCE(email_stats.sent_recipients, 0)::int AS sent_recipients,
                COALESCE(email_stats.opened_recipients, 0)::int AS opened_recipients,
                COALESCE(email_stats.clicked_recipients, 0)::int AS clicked_recipients,
                COALESCE(email_stats.recipient_details, '[]'::jsonb) AS recipient_details
         FROM promotion_email_campaigns campaigns
         LEFT JOIN LATERAL (
           SELECT
             COUNT(*)::int AS queued_recipients,
             COUNT(*) FILTER (WHERE LOWER(COALESCE(status, '')) IN ('sent', 'delivered', 'opened', 'clicked'))::int AS sent_recipients,
             COUNT(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened_recipients,
             COUNT(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicked_recipients,
             COALESCE(
               jsonb_agg(
                 jsonb_build_object(
                   'id', id,
                   'recipient', recipient,
                   'status', status,
                   'opened_at', opened_at,
                   'clicked_at', clicked_at,
                   'created_at', created_at,
                   'metadata', metadata
                 )
                 ORDER BY id
               ),
               '[]'::jsonb
             ) AS recipient_details
           FROM promotion_email_logs
           WHERE campaign_id = campaigns.id
         ) email_stats ON TRUE
         ORDER BY campaigns.created_at DESC`
      ),
      pool.query("SELECT * FROM marketing_banners ORDER BY created_at DESC"),
      pool.query("SELECT * FROM marketing_popups ORDER BY created_at DESC"),
      pool.query("SELECT * FROM announcement_bar ORDER BY created_at DESC"),
      pool.query("SELECT * FROM promotion_push_notifications ORDER BY created_at DESC"),
      pool.query("SELECT * FROM automation_rules ORDER BY created_at DESC"),
      pool.query("SELECT * FROM promotion_activity_logs ORDER BY created_at DESC LIMIT 50"),
      pool.query(
        `SELECT applications.id, applications.offer_id, applications.contributor_id,
                applications.status, applications.created_at,
                applications.benefit_earning_id,
                applications.benefit_approved_at,
                (applications.benefit_earning_id IS NOT NULL) AS benefit_approved,
                approved_earning.amount AS paid_amount,
                users.username, users.email, users.full_name,
                campaigns.name AS offer_name, campaigns.status AS offer_status,
                campaigns.end_date::text AS offer_end_date,
                campaigns.metadata->>'eligibility_requirements' AS eligibility_requirements,
                campaigns.metadata->>'eligibility_requirement_value' AS eligibility_requirement_value,
                campaigns.metadata->>'benefit_type' AS benefit_type,
                campaigns.metadata->>'benefit_value' AS benefit_value,
                CASE campaigns.metadata->>'eligibility_requirements'
                  WHEN 'uploads' THEN COALESCE(progress.upload_count, 0)::numeric
                  WHEN 'downloads' THEN COALESCE(progress.download_count, 0)::numeric
                  WHEN 'earnings' THEN COALESCE(progress.earnings_count, 0)::numeric
                  ELSE 0::numeric
                END AS progress_count
         FROM contributor_offer_applications applications
         JOIN users ON users.id = applications.contributor_id
         JOIN marketing_campaigns campaigns ON campaigns.id = applications.offer_id
         LEFT JOIN earnings approved_earning ON approved_earning.id = applications.benefit_earning_id
         LEFT JOIN LATERAL (
           SELECT
             (SELECT COUNT(*)::int
              FROM images
              WHERE images.uploaded_by = applications.contributor_id
                AND images.id > applications.baseline_asset_id) AS upload_count,
             (SELECT COUNT(*)::int
              FROM downloads
              JOIN images ON images.id = downloads.image_id
              WHERE images.uploaded_by = applications.contributor_id
                AND downloads.downloaded_at > applications.created_at) AS download_count,
             (SELECT COALESCE(SUM(earnings.amount), 0)::numeric
              FROM earnings
              WHERE earnings.contributor_id = applications.contributor_id
                AND earnings.status <> 'rejected'
                AND earnings.created_at > applications.created_at) AS earnings_count
         ) progress ON TRUE
         ORDER BY applications.created_at DESC, applications.id DESC`
      ),
      pool.query(
        `WITH calendar AS (
           SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date AS today
         ), bounds AS (
           SELECT
             today,
             today - 29 AS last_30_days_start,
             date_trunc('month', today::timestamp)::date AS current_month_start,
             date_trunc('quarter', today::timestamp)::date AS current_quarter_start,
             CASE
               WHEN EXTRACT(MONTH FROM today) >= 4
                 THEN make_date(EXTRACT(YEAR FROM today)::int, 4, 1)
               ELSE make_date(EXTRACT(YEAR FROM today)::int - 1, 4, 1)
             END AS current_financial_year_start
           FROM calendar
         ), redemptions AS (
           SELECT (redeemed_at AT TIME ZONE 'Asia/Kolkata')::date AS redeemed_date, amount
           FROM coupon_redemptions
         )
         SELECT jsonb_build_object(
           'last_30_days', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date BETWEEN last_30_days_start AND today),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date BETWEEN last_30_days_start AND today), 0)
           ),
           'current_month', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date >= current_month_start AND redeemed_date <= today),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_month_start AND redeemed_date <= today), 0)
           ),
           'current_quarter', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date >= current_quarter_start AND redeemed_date <= today),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_quarter_start AND redeemed_date <= today), 0)
           ),
           'last_quarter', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date >= current_quarter_start - INTERVAL '3 months' AND redeemed_date < current_quarter_start),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_quarter_start - INTERVAL '3 months' AND redeemed_date < current_quarter_start), 0)
           ),
           'current_financial_year', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date >= current_financial_year_start AND redeemed_date <= today),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_financial_year_start AND redeemed_date <= today), 0)
           ),
           'last_financial_year', jsonb_build_object(
             'uses', COUNT(*) FILTER (WHERE redeemed_date >= current_financial_year_start - INTERVAL '1 year' AND redeemed_date < current_financial_year_start),
             'revenue', COALESCE(SUM(amount) FILTER (WHERE redeemed_date >= current_financial_year_start - INTERVAL '1 year' AND redeemed_date < current_financial_year_start), 0)
           )
         ) AS analytics
         FROM redemptions
         CROSS JOIN bounds`
      )
    ]);

    const couponRows = coupons.rows.map(({ coupon_start_at, coupon_end_at, ...coupon }) => ({
      ...coupon,
      start_at: coupon_start_at,
      end_at: coupon_end_at
    }));

    return res.json({
      dashboard,
      coupon_analytics: couponAnalytics.rows[0]?.analytics || {},
      coupons: couponRows,
      campaigns: campaigns.rows,
      flash_sales: flashSales.rows,
      referrals: referrals.rows,
      loyalty: loyalty.rows,
      gift_cards: giftCards.rows,
      bundles: bundles.rows,
      newsletters: newsletters.rows,
      banners: banners.rows,
      popups: popups.rows,
      announcements: announcements.rows,
      push_notifications: pushNotifications.rows,
      automation_rules: automations.rows,
      contributor_applications: contributorApplications.rows,
      activity_logs: activityLogs.rows
    });
  } catch (err) {
    console.error("Failed to load promotions data", err);
    return res.status(500).json({ error: "Failed to load promotions data." });
  }
});

app.post("/admin/promotions", verifyAdmin, async (req, res) => {
  try {
    const { resource, action, data = {} } = req.body || {};
    if (!resource || !action) {
      return res.status(400).json({ error: "resource and action are required" });
    }
    if (resource === "bundle" && ["create", "update"].includes(action)) {
      if (!String(data.name || "").trim()) {
        return res.status(400).json({ error: "Bundle discount name is required." });
      }
      if (!["active", "draft"].includes(String(data.status || "").trim().toLowerCase())) {
        return res.status(400).json({ error: "Bundle discount status must be active or draft." });
      }
      data.name = String(data.name).trim();
      data.status = String(data.status).trim().toLowerCase();
      let metadata = data.metadata || {};
      if (typeof metadata === "string") {
        try {
          metadata = JSON.parse(metadata);
        } catch (error) {
          return res.status(400).json({ error: "Bundle discount metadata must be valid JSON." });
        }
      }
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
        return res.status(400).json({ error: "Bundle discount metadata must be an object." });
      }
      const validation = validateBundleDiscountTiers(metadata.discount_tiers);
      if (validation.error) return res.status(400).json({ error: validation.error });
      const schedule = validateBundleDiscountSchedule(metadata.start_date, metadata.end_date);
      if (schedule.error) return res.status(400).json({ error: schedule.error });
      data.metadata = {
        ...metadata,
        discount_tiers: validation.tiers,
        start_date: schedule.start_date,
        end_date: schedule.end_date
      };
    }

    const logActivity = async (actionName, details, metadata = {}) => {
      await pool.query(
        `INSERT INTO promotion_activity_logs (action, details, actor_id, metadata) VALUES ($1, $2, $3, $4)`,
        [actionName, details, req.user?.id || null, JSON.stringify(metadata)]
      );
      await recordBusinessEvent(pool, "ADMIN_ACTION", {
        userId: req.user?.id,
        userRole: "admin",
        description: details,
        metadata: { action: actionName, ...metadata }
      });
    };

    const insertIntoTable = async (table, fields, values) => {
      const columns = Object.keys(fields);
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
      const query = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) RETURNING *`;
      const result = await pool.query(query, values);
      return result.rows[0];
    };

    const updateTable = async (table, id, fields) => {
      const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
      if (entries.length === 0) {
        return null;
      }
      const setClause = entries.map(([key], index) => `${key} = $${index + 1}`).join(", ");
      const values = entries.map(([, value]) => value);
      const result = await pool.query(`UPDATE ${table} SET ${setClause}, updated_at = now() WHERE id = $${entries.length + 1} RETURNING *`, [...values, id]);
      return result.rows[0];
    };

    if (resource === "newsletter") {
      if (action === "delete") {
        await pool.query("DELETE FROM promotion_email_campaigns WHERE id = $1", [data.id]);
        await logActivity("newsletter_deleted", `Deleted newsletter campaign ${data.id}`, { campaignId: data.id });
        return res.json({ ok: true });
      }

      if (!["draft", "schedule", "send", "update"].includes(action)) {
        return res.status(400).json({ error: "Choose Draft, Scheduled, or Send." });
      }

      let existingCampaign = null;
      const isEditingCampaign = data.id !== undefined && data.id !== null;
      if (action === "update" || isEditingCampaign) {
        const campaignId = Number(data.id);
        if (!Number.isInteger(campaignId) || campaignId <= 0) {
          return res.status(400).json({ error: "Invalid newsletter campaign." });
        }
        const existingResult = await pool.query(
          "SELECT id, status FROM promotion_email_campaigns WHERE id = $1",
          [campaignId]
        );
        existingCampaign = existingResult.rows[0];
        if (!existingCampaign) {
          return res.status(404).json({ error: "Newsletter campaign not found." });
        }
        if (existingCampaign.status === "sending") {
          return res.status(409).json({ error: "A newsletter campaign cannot be edited while it is being sent." });
        }
      }

      const name = String(data.name || "").trim();
      const subject = String(data.subject || "").trim();
      const audience = String(data.audience || "").trim().toLowerCase();
      const body = sanitizeHtml(String(data.body || ""), NEWSLETTER_HTML_OPTIONS).trim();
      const recipients = normalizeRecipientEmails(data.recipients);
      if (data.attachments !== undefined && !Array.isArray(data.attachments)) {
        return res.status(400).json({ error: "Newsletter attachments must be a list of uploaded files." });
      }
      const attachmentInputs = Array.isArray(data.attachments) ? data.attachments : [];
      if (attachmentInputs.length > 5) {
        return res.status(400).json({ error: "You can attach up to 5 files." });
      }
      const attachments = [];
      if (attachmentInputs.length > 0) {
        const attachmentDirectory = getNewsletterAttachmentDirectory();
        const resolvedDirectory = path.resolve(attachmentDirectory);
        for (const attachment of attachmentInputs) {
          const filename = String(attachment?.filename || "");
          if (!isNewsletterAttachmentFilename(filename)) {
            return res.status(400).json({ error: "An uploaded newsletter attachment is invalid." });
          }
          const filePath = path.resolve(resolvedDirectory, filename);
          if (path.dirname(filePath) !== resolvedDirectory) {
            return res.status(400).json({ error: "An uploaded newsletter attachment is invalid." });
          }
          let stats;
          try {
            stats = await fs.promises.lstat(filePath);
          } catch (error) {
            if (error.code === "ENOENT") {
              return res.status(400).json({ error: "An uploaded newsletter attachment is unavailable." });
            }
            throw error;
          }
          if (!stats.isFile()) {
            return res.status(400).json({ error: "An uploaded newsletter attachment is unavailable." });
          }
          const suppliedName = String(attachment?.name || "attachment").split(/[\\/]/).pop();
          const safeName = suppliedName
            .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_")
            .trim()
            .slice(0, 180) || "attachment";
          const contentType = getNewsletterAttachmentContentType(filename);
          const isInlineImage = contentType.startsWith("image/");
          const cid = String(attachment?.cid || "");
          const validNewsletterImageCid = /^newsletter-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@newsletter\.gfxunlimit$/.test(cid);
          if (isInlineImage && !validNewsletterImageCid) {
            return res.status(400).json({ error: "An uploaded newsletter image is invalid." });
          }
          attachments.push({
            filename,
            name: safeName,
            size: stats.size,
            ...(isInlineImage ? { cid } : {})
          });
        }
        if (attachments.reduce((total, attachment) => total + attachment.size, 0) > 20 * 1024 * 1024) {
          return res.status(400).json({ error: "Newsletter attachments must total 20 MB or less." });
        }
      }
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (action !== "draft" && (!name || !subject || !body)) {
        return res.status(400).json({ error: "Campaign name, subject, and email body are required." });
      }
      if (!NEWSLETTER_AUDIENCES.has(audience)) {
        return res.status(400).json({ error: "Choose a valid newsletter audience." });
      }
      if (recipients.some((email) => !emailPattern.test(email))) {
        return res.status(400).json({ error: "Remove invalid email addresses from the recipient list." });
      }
      if (action !== "draft" && recipients.length === 0) {
        return res.status(400).json({ error: "Select at least one recipient email." });
      }

      let scheduledAt = null;
      const shouldRemainScheduled = action === "schedule"
        || (action === "update" && existingCampaign.status === "scheduled");
      if (shouldRemainScheduled) {
        const scheduleValue = String(data.schedule || "").trim();
        scheduledAt = new Date(scheduleValue);
        if (!scheduleValue || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
          return res.status(400).json({ error: "Choose a future schedule date and time in IST." });
        }
      }

      if (action === "update") {
        const updated = await pool.query(
          `UPDATE promotion_email_campaigns
           SET name = $1,
               subject = $2,
               schedule = $3,
               audience = $4,
               body = $5,
               recipients = $6::jsonb,
               attachments = $7::jsonb,
               scheduled_at = $8,
               updated_at = NOW()
           WHERE id = $9 AND status = $10 AND status <> 'sending'
           RETURNING *`,
          [
            name,
            subject,
            scheduledAt ? scheduledAt.toISOString() : null,
            audience,
            body,
            JSON.stringify(recipients),
            JSON.stringify(attachments),
            scheduledAt,
            existingCampaign.id,
            existingCampaign.status
          ]
        );
        if (!updated.rows[0]) {
          return res.status(409).json({ error: "The newsletter campaign changed before it could be updated. Refresh and try again." });
        }
        await logActivity("newsletter_updated", `Updated newsletter campaign ${existingCampaign.id}`, {
          campaignId: existingCampaign.id
        });
        return res.json({ campaign: updated.rows[0] });
      }

      const status = action === "send" ? "sending" : action === "schedule" ? "scheduled" : "draft";
      if (existingCampaign) {
        const updated = await pool.query(
          `UPDATE promotion_email_campaigns
           SET name = $1,
               subject = $2,
               schedule = $3,
               audience = $4,
               status = $5,
               body = $6,
               recipients = $7::jsonb,
               attachments = $8::jsonb,
               scheduled_at = $9,
               updated_at = NOW()
           WHERE id = $10 AND status = $11 AND status <> 'sending'
           RETURNING *`,
          [
            name,
            subject,
            scheduledAt ? scheduledAt.toISOString() : null,
            audience,
            status,
            body,
            JSON.stringify(recipients),
            JSON.stringify(attachments),
            scheduledAt,
            existingCampaign.id,
            existingCampaign.status
          ]
        );
        if (!updated.rows[0]) {
          return res.status(409).json({ error: "The newsletter campaign changed before it could be updated. Refresh and try again." });
        }
        existingCampaign = updated.rows[0];
      }
      if (existingCampaign) {
        let campaign = existingCampaign;
        if (action === "send") {
          try {
            const delivery = await queueNewsletterCampaign({
              poolRef: pool,
              campaign,
              attachmentStorageDirectory: getNewsletterAttachmentDirectory
            });
            campaign = delivery.campaign;
            await logActivity("newsletter_sent", `Queued newsletter campaign ${campaign.id}`, {
              campaignId: campaign.id,
              recipients: delivery.queued,
            });
            return res.json({ campaign, queued: delivery.queued });
          } catch (error) {
            await pool.query(
              `UPDATE promotion_email_campaigns
               SET status = 'draft',
                   metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
                   updated_at = NOW()
               WHERE id = $1`,
              [campaign.id, JSON.stringify({ delivery_error: error.message || String(error) })]
            );
            throw error;
          }
        }
        await logActivity(
          action === "schedule" ? "newsletter_scheduled" : "newsletter_drafted",
          `${action === "schedule" ? "Scheduled" : "Saved draft"} newsletter campaign ${campaign.id}`,
          { campaignId: campaign.id }
        );
        return res.json({ campaign });
      }

      const inserted = await pool.query(
        `INSERT INTO promotion_email_campaigns
           (name, subject, schedule, audience, status, body, recipients, attachments, scheduled_at, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, '{}'::jsonb)
         RETURNING *`,
        [
          name || "Untitled newsletter",
          subject,
          scheduledAt ? scheduledAt.toISOString() : null,
          audience,
          status,
          body,
          JSON.stringify(recipients),
          JSON.stringify(attachments),
          scheduledAt,
        ]
      );
      let campaign = inserted.rows[0];

      if (action === "send") {
        try {
          const delivery = await queueNewsletterCampaign({
            poolRef: pool,
            campaign,
            attachmentStorageDirectory: getNewsletterAttachmentDirectory
          });
          campaign = delivery.campaign;
          await logActivity("newsletter_sent", `Queued newsletter campaign ${campaign.id}`, {
            campaignId: campaign.id,
            recipients: delivery.queued,
          });
          return res.json({ campaign, queued: delivery.queued });
        } catch (error) {
          await pool.query(
            `UPDATE promotion_email_campaigns
             SET status = 'draft',
                 metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
                 updated_at = NOW()
             WHERE id = $1`,
            [campaign.id, JSON.stringify({ delivery_error: error.message || String(error) })]
          );
          throw error;
        }
      }

      await logActivity(
        action === "schedule" ? "newsletter_scheduled" : "newsletter_drafted",
        `${action === "schedule" ? "Scheduled" : "Saved draft"} newsletter campaign ${campaign.id}`,
        { campaignId: campaign.id }
      );
      return res.json({ campaign });
    }

    if (resource === "coupon") {
      if (action === "create") {
        const couponType = String(data.coupon_type || "manual").toLowerCase();
        const isAutoGenerated = couponType === "auto";
        const deliveryEmail = String(data.delivery_email || "").trim();
        let recipientUser = null;
        if (isAutoGenerated) {
          if (Boolean(deliveryEmail) === Boolean(data.delivery_user_id)) {
            return res.status(400).json({ error: "Choose either an email address or a customer for the generated coupon." });
          }
          if (data.delivery_user_id) {
            const recipientResult = await pool.query(
              "SELECT id, email, full_name, username FROM users WHERE id = $1 AND LOWER(BTRIM(COALESCE(role, ''))) = 'customer' AND LOWER(BTRIM(COALESCE(status, ''))) = 'active' AND email IS NOT NULL AND BTRIM(email) <> ''",
              [data.delivery_user_id]
            );
            recipientUser = recipientResult.rows[0] || null;
            if (!recipientUser) {
              return res.status(400).json({ error: "Select a valid customer with an email address." });
            }
          } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(deliveryEmail)) {
            return res.status(400).json({ error: "Enter a valid email address for the generated coupon." });
          }
        } else if (!String(data.code || "").trim()) {
          return res.status(400).json({ error: "Coupon code is required for a manual coupon." });
        }

        let normalizedCode;
        if (isAutoGenerated) {
          const couponCodeCharacters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
          do {
            normalizedCode = Array.from(
              { length: 21 },
              () => couponCodeCharacters[crypto.randomInt(0, couponCodeCharacters.length)]
            ).join("");
          } while ((await pool.query("SELECT 1 FROM coupon_codes WHERE code = $1 LIMIT 1", [normalizedCode])).rows.length > 0);
        } else {
          normalizedCode = String(data.code).trim().toUpperCase();
        }
        const emailRecipient = recipientUser?.email || deliveryEmail;
        const couponMetadata = {
          ...(data.metadata || {}),
          ...(recipientUser ? {
            restricted_user_id: recipientUser.id,
            restricted_username: recipientUser.username
          } : {}),
          ...(isAutoGenerated ? { delivery_email: emailRecipient } : {})
        };
        const record = await insertIntoTable("coupon_codes", {
          name: data.name || "Coupon",
          code: normalizedCode,
          coupon_type: couponType,
          discount_type: data.discount_type || "percentage",
          discount_value: data.discount_value ?? 0,
          status: data.status || "active",
          start_at: data.start_at || null,
          end_at: data.end_at || null,
          usage_limit: data.usage_limit ?? 0,
          notes: data.notes || "",
          metadata: JSON.stringify(couponMetadata)
        }, [
          data.name || "Coupon",
          normalizedCode,
          couponType,
          data.discount_type || "percentage",
          data.discount_value ?? 0,
          data.status || "active",
          data.start_at || null,
          data.end_at || null,
          data.usage_limit ?? 0,
          data.notes || "",
          JSON.stringify(couponMetadata)
        ]);
        if (isAutoGenerated) {
          try {
            const settingsResult = await pool.query("SELECT * FROM email_settings ORDER BY id DESC LIMIT 1");
            const recipientName = recipientUser?.full_name || recipientUser?.username || "there";
            const safeRecipientName = String(recipientName).replace(/[&<>"']/g, (character) => ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;"
            })[character]);
            await sendMail(settingsResult.rows[0] || {}, {
              to: emailRecipient,
              subject: "Your GFXunlimit coupon code",
              text: `Hello ${recipientName},\n\nYour coupon code is ${normalizedCode}.\n`,
              html: `<p>Hello ${safeRecipientName},</p><p>Your GFXunlimit coupon code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:2px">${normalizedCode}</p>`
            });
          } catch (mailError) {
            await pool.query("DELETE FROM coupon_codes WHERE id = $1", [record.id]);
            console.error("Failed to send generated coupon email", mailError);
            return res.status(502).json({ error: "Coupon email could not be sent. Check the email configuration and try again." });
          }
        }
        await logActivity("coupon_created", `Created coupon ${record.code}`, { couponId: record.id });
        await createCouponNotifications(pool, {
          userIds: [req.user.id],
          message: `Coupon "${record.code}" was created by an admin.`
        });
        return res.json(record);
      }
      if (action === "update") {
        const normalizedCode = data.code ? String(data.code).trim().toUpperCase() : undefined;
        const record = await updateTable("coupon_codes", data.id, {
          name: data.name,
          code: normalizedCode,
          coupon_type: data.coupon_type,
          discount_type: data.discount_type,
          discount_value: data.discount_value,
          status: data.status,
          start_at: data.start_at === undefined ? undefined : data.start_at || null,
          end_at: data.end_at === undefined ? undefined : data.end_at || null,
          usage_limit: data.usage_limit,
          notes: data.notes,
          metadata: data.metadata ? JSON.stringify(data.metadata) : undefined
        });
        await logActivity("coupon_updated", `Updated coupon ${data.id}`, { couponId: data.id });
        return res.json(record || { ok: true });
      }
      if (action === "delete") {
        await pool.query("DELETE FROM coupon_codes WHERE id = $1", [data.id]);
        await logActivity("coupon_deleted", `Deleted coupon ${data.id}`, { couponId: data.id });
        return res.json({ ok: true });
      }
      if (action === "duplicate") {
        const source = await pool.query("SELECT * FROM coupon_codes WHERE id = $1", [data.id]);
        if (source.rows.length === 0) return res.status(404).json({ error: "Coupon not found" });
        const original = source.rows[0];
        const record = await insertIntoTable("coupon_codes", {
          name: `${original.name || "Coupon"} Copy`,
          code: `${original.code || "PROMO"}-COPY-${Date.now()}`,
          coupon_type: original.coupon_type,
          discount_type: original.discount_type,
          discount_value: original.discount_value,
          status: original.status,
          start_at: original.start_at,
          end_at: original.end_at,
          usage_limit: original.usage_limit,
          notes: original.notes,
          metadata: original.metadata
        }, [
          `${original.name || "Coupon"} Copy`,
          `${original.code || "PROMO"}-COPY-${Date.now()}`,
          original.coupon_type,
          original.discount_type,
          original.discount_value,
          original.status,
          original.start_at,
          original.end_at,
          original.usage_limit,
          original.notes,
          original.metadata
        ]);
        await logActivity("coupon_duplicated", `Duplicated coupon ${data.id}`, { couponId: record.id });
        return res.json(record);
      }
    }

    if (resource === "campaign") {
      if (data.campaign_type === "contributor_offer") {
        const dateError = validateContributorOfferDates(data);
        if (dateError) return res.status(400).json({ error: dateError });
      }
      if (action === "create") {
        const isContributorOffer = data.campaign_type === "contributor_offer";
        const record = await insertIntoTable("marketing_campaigns", {
          name: data.name || "Campaign",
          campaign_type: data.campaign_type || "launch",
          objective: data.objective || "",
          status: isContributorOffer ? getContributorOfferStatusForSave(data.status) : data.status || "planned",
          budget: data.budget ?? 0,
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          audience: data.audience || "",
          priority: data.priority || "medium",
          notes: data.notes || "",
          metadata: JSON.stringify(data.metadata || {})
        }, [
          data.name || "Campaign",
          data.campaign_type || "launch",
          data.objective || "",
          data.status || "planned",
          data.budget ?? 0,
          data.start_date || null,
          data.end_date || null,
          data.audience || "",
          data.priority || "medium",
          data.notes || "",
          JSON.stringify(data.metadata || {})
        ]);
        if (isContributorOffer) await syncContributorOfferStatuses();
        await logActivity("campaign_created", `Created campaign ${record.name}`, { campaignId: record.id });
        return res.json(record);
      }
      if (action === "update") {
        const isContributorOffer = data.campaign_type === "contributor_offer";
        const record = await updateTable("marketing_campaigns", data.id, {
          name: data.name,
          campaign_type: data.campaign_type,
          objective: data.objective,
          status: isContributorOffer ? getContributorOfferStatusForSave(data.status) : data.status,
          budget: data.budget,
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          audience: data.audience,
          priority: data.priority,
          notes: data.notes,
          metadata: data.metadata ? JSON.stringify(data.metadata) : undefined
        });
        if (isContributorOffer) await syncContributorOfferStatuses();
        await logActivity("campaign_updated", `Updated campaign ${data.id}`, { campaignId: data.id });
        return res.json(record || { ok: true });
      }
      if (action === "delete") {
        await pool.query("DELETE FROM marketing_campaigns WHERE id = $1", [data.id]);
        await logActivity("campaign_deleted", `Deleted campaign ${data.id}`, { campaignId: data.id });
        return res.json({ ok: true });
      }
    }

    if (resource === "flash_sale") {
      if (action === "create") {
        const scheduleError = await validateScheduledFlashSale(data.status || "scheduled", data.start_date);
        if (scheduleError) return res.status(400).json({ error: scheduleError });
        const record = await insertIntoTable("flash_sales", {
          name: data.name || "Flash Sale",
          discount_rule: data.discount_rule || "",
          status: data.status || "scheduled",
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          featured_placement: data.featured_placement || "homepage",
          metadata: JSON.stringify(data.metadata || {})
        }, [
          data.name || "Flash Sale",
          data.discount_rule || "",
          data.status || "scheduled",
          data.start_date || null,
          data.end_date || null,
          data.featured_placement || "homepage",
          JSON.stringify(data.metadata || {})
        ]);
        await logActivity("flash_sale_created", `Created flash sale ${record.name}`, { flashSaleId: record.id });
        return res.json(record);
      }
      if (action === "update") {
        const existingSale = await pool.query(
          "SELECT status, start_date::text AS start_date FROM flash_sales WHERE id = $1",
          [data.id]
        );
        const currentSale = existingSale.rows[0] || {};
        const effectiveStatus = data.status ?? currentSale.status;
        const effectiveStartDate = Object.prototype.hasOwnProperty.call(data, "start_date")
          ? data.start_date
          : currentSale.start_date;
        const scheduleError = await validateScheduledFlashSale(effectiveStatus, effectiveStartDate);
        if (scheduleError) return res.status(400).json({ error: scheduleError });
        const record = await updateTable("flash_sales", data.id, {
          name: data.name,
          discount_rule: data.discount_rule,
          status: data.status,
          start_date: data.start_date || null,
          end_date: data.end_date || null,
          featured_placement: data.featured_placement,
          metadata: data.metadata ? JSON.stringify(data.metadata) : undefined
        });
        await logActivity("flash_sale_updated", `Updated flash sale ${data.id}`, { flashSaleId: data.id });
        return res.json(record || { ok: true });
      }
      if (action === "delete") {
        await pool.query("DELETE FROM flash_sales WHERE id = $1", [data.id]);
        await logActivity("flash_sale_deleted", `Deleted flash sale ${data.id}`, { flashSaleId: data.id });
        return res.json({ ok: true });
      }
    }

    const resourceTableMap = {
      referral: "referral_programs",
      loyalty: "loyalty_programs",
      gift_card: "gift_cards",
      bundle: "bundle_offers",
      newsletter: "promotion_email_campaigns",
      banner: "marketing_banners",
      popup: "marketing_popups",
      announcement: "announcement_bar",
      push_notification: "promotion_push_notifications",
      automation: "automation_rules"
    };

    if (resourceTableMap[resource]) {
      const table = resourceTableMap[resource];
      if (action === "create") {
        const payload = Object.keys(data).reduce((acc, key) => {
          acc[key] = data[key];
          return acc;
        }, {});
        const insertFields = {
          name: payload.name || "Entry",
          ...payload,
          metadata: JSON.stringify(payload.metadata || {})
        };
        const values = Object.keys(insertFields).map((key) => insertFields[key]);
        const columns = Object.keys(insertFields);
        const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
        const result = await pool.query(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) RETURNING *`, values);
        await logActivity(`${resource}_created`, `Created ${resource} entry`, { resourceId: result.rows[0].id });
        return res.json(result.rows[0]);
      }
      if (action === "delete") {
        await pool.query(`DELETE FROM ${table} WHERE id = $1`, [data.id]);
        await logActivity(`${resource}_deleted`, `Deleted ${resource} entry`, { resourceId: data.id });
        return res.json({ ok: true });
      }
      if (action === "update") {
        const fields = { ...data };
        delete fields.id;
        const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
        const setClause = entries.map(([key], index) => `${key} = $${index + 1}`).join(", ");
        const values = entries.map(([, value]) => value);
        const result = await pool.query(`UPDATE ${table} SET ${setClause}, updated_at = now() WHERE id = $${entries.length + 1} RETURNING *`, [...values, data.id]);
        await logActivity(`${resource}_updated`, `Updated ${resource} entry`, { resourceId: data.id });
        return res.json(result.rows[0] || { ok: true });
      }
    }

    return res.status(400).json({ error: "Unsupported resource" });
  } catch (err) {
    console.error("Failed to process promotions update", err);
    return res.status(500).json({ error: "Failed to process promotions update." });
  }
});

const BLOG_ANALYTICS_EVENTS = new Set([
  "BLOG_VIEW", "BLOG_SCROLL", "BLOG_READING_TIME", "INTERNAL_LINK_CLICK", "EXTERNAL_LINK_CLICK",
  "BLOG_CTA_CLICK", "BLOG_SHARE", "BLOG_COMMENT", "BLOG_SIGNUP", "BLOG_DOWNLOAD", "BLOG_PURCHASE", "BLOG_SUBSCRIPTION"
]);

const blogAnalyticsSource = (referrer) => {
  const value = String(referrer || "").toLowerCase();
  if (!value) return "Direct";
  if (/google|bing|yahoo|duckduckgo/.test(value)) return "Organic Search";
  if (/facebook|instagram|twitter|x\.com|linkedin|pinterest|reddit|whatsapp/.test(value)) return "Social";
  if (/mail|newsletter/.test(value)) return "Email";
  return "Referral";
};

app.post("/analytics/events", async (req, res) => {
  try {
    const eventType = String(req.body?.eventType || "").trim().toUpperCase();
    if (!BLOG_ANALYTICS_EVENTS.has(eventType)) return res.status(400).json({ error: "Unsupported blog analytics event" });
    const blogId = Number(req.body?.blogId);
    if (!Number.isInteger(blogId) || blogId < 1) return res.status(400).json({ error: "Invalid blog id" });
    const metadata = {
      blog_id: String(blogId),
      visitor_id: String(req.body?.visitorId || "").slice(0, 120),
      session_id: String(req.body?.sessionId || "").slice(0, 120),
      page_url: String(req.body?.pageUrl || "").slice(0, 500),
      referrer: String(req.body?.referrer || "").slice(0, 500),
      source: blogAnalyticsSource(req.body?.referrer),
      device_type: String(req.body?.deviceType || "unknown").slice(0, 30),
      country: String(req.body?.country || "Unknown").slice(0, 80),
      ...Object.fromEntries(Object.entries(req.body?.metadata || {}).slice(0, 12).map(([key, value]) => [key, String(value).slice(0, 500)]))
    };
    await pool.query(
      `INSERT INTO activity_events(event_type, description, metadata, success)
       VALUES($1, $2, $3, TRUE)`,
      [eventType, `Blog analytics: ${eventType}`, metadata]
    );
    res.status(202).json({ accepted: true });
  } catch (error) {
    console.error("Failed to record blog analytics event", error.message || error);
    res.status(202).json({ accepted: false });
  }
});

const getAnalyticsDateClause = (column, range) => {
  const dateColumn = {
    "e.created_at": "e.created_at",
    "ae.created_at": "ae.created_at",
    "view_event.created_at": "view_event.created_at",
    "like_event.created_at": "like_event.created_at",
    "favorite_event.created_at": "favorite_event.created_at",
    "share_event.created_at": "share_event.created_at",
    "cs.created_at": "cs.created_at",
    "i.created_at": "i.created_at",
    "subscription_order.created_at": "subscription_order.created_at",
    "cs.custom_end_date": "cs.custom_end_date",
    "subscription_usage.created_at": "subscription_usage.created_at",
    "subscription_usage.custom_end_date": "subscription_usage.custom_end_date",
    "subscription_usage.last_download_at": "subscription_usage.last_download_at",
    "subscription_download.downloaded_at": "subscription_download.downloaded_at",
    "d.downloaded_at": "d.downloaded_at",
    "nt.created_at": "nt.created_at",
    "v.visited_at": "v.visited_at",
    "u.created_at": "u.created_at",
    "COALESCE(i.featured_at, i.updated_at)": "COALESCE(i.featured_at, i.updated_at)"
  }[column] || "o.created_at";
  switch (range) {
    case "today":
      return `${dateColumn} >= CURRENT_DATE AND ${dateColumn} < CURRENT_DATE + INTERVAL '1 day'`;
    case "yesterday":
      return `${dateColumn} >= CURRENT_DATE - INTERVAL '1 day' AND ${dateColumn} < CURRENT_DATE`;
    case "this_week":
      return `${dateColumn} >= date_trunc('week', CURRENT_DATE)`;
    case "this_month":
      return `${dateColumn} >= date_trunc('month', CURRENT_DATE)`;
    case "previous_month":
      return `${dateColumn} >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' AND ${dateColumn} < date_trunc('month', CURRENT_DATE)`;
    case "this_quarter":
      return `${dateColumn} >= date_trunc('quarter', CURRENT_DATE)`;
    case "previous_quarter":
      return `${dateColumn} >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months' AND ${dateColumn} < date_trunc('quarter', CURRENT_DATE)`;
    case "this_year":
      return `${dateColumn} >= date_trunc('year', CURRENT_DATE)`;
    case "previous_year":
      return `${dateColumn} >= date_trunc('year', CURRENT_DATE) - INTERVAL '1 year' AND ${dateColumn} < date_trunc('year', CURRENT_DATE)`;
    case "lifetime":
      return "";
    case "24h":
      return `${dateColumn} >= CURRENT_TIMESTAMP - INTERVAL '24 hours'`;
    case "7d":
      return `${dateColumn} >= CURRENT_DATE - INTERVAL '7 days'`;
    case "90d":
      return `${dateColumn} >= CURRENT_DATE - INTERVAL '90 days'`;
    case "30d":
    default:
      return `${dateColumn} >= CURRENT_DATE - INTERVAL '30 days'`;
  }
};

const ANALYTICS_DATE_RANGE_STARTS = new Map([
  ["today", "CURRENT_DATE"],
  ["yesterday", "CURRENT_DATE - INTERVAL '1 day'"],
  ["this_week", "date_trunc('week', CURRENT_DATE)"],
  ["this_month", "date_trunc('month', CURRENT_DATE)"],
  ["previous_month", "date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'"],
  ["this_quarter", "date_trunc('quarter', CURRENT_DATE)"],
  ["previous_quarter", "date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months'"],
  ["this_year", "date_trunc('year', CURRENT_DATE)"],
  ["previous_year", "date_trunc('year', CURRENT_DATE) - INTERVAL '1 year'"],
  ["24h", "CURRENT_TIMESTAMP - INTERVAL '24 hours'"],
  ["7d", "CURRENT_DATE - INTERVAL '7 days'"],
  ["30d", "CURRENT_DATE - INTERVAL '30 days'"],
  ["90d", "CURRENT_DATE - INTERVAL '90 days'"]
]);

const getAnalyticsDateRangeStartExpression = (range) => (
  ANALYTICS_DATE_RANGE_STARTS.get(range) || "CURRENT_DATE - INTERVAL '30 days'"
);

app.get("/admin/analytics/blogs", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const values = [];
    let dateClause = getAnalyticsDateClause("e.created_at", range) || "TRUE";
    if (range === "custom") {
      const clauses = [];
      if (fromDate) { values.push(fromDate); clauses.push(`e.created_at >= $${values.length}::date`); }
      if (toDate) { values.push(toDate); clauses.push(`e.created_at < ($${values.length}::date + INTERVAL '1 day')`); }
      dateClause = clauses.join(" AND ") || getAnalyticsDateClause("e.created_at", "30d");
    }
    const eventClause = `e.event_type = ANY($${values.length + 1}::text[]) AND ${dateClause}`;
    const eventValues = [...values, [...BLOG_ANALYTICS_EVENTS]];
    const blogJoin = "CASE WHEN e.metadata->>'blog_id' ~ '^[0-9]+$' THEN (e.metadata->>'blog_id')::bigint END";
    const [overview, timeline, top, categories, authors, links, sources, devices, countries, statuses] = await Promise.all([
      pool.query(`SELECT
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "totalViews",
        COUNT(DISTINCT e.metadata->>'visitor_id') FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "uniqueVisitors",
        ROUND(AVG(NULLIF(e.metadata->>'duration_seconds', '')::numeric) FILTER (WHERE e.event_type = 'BLOG_READING_TIME'), 1)::numeric AS "averageReadingTime",
        COUNT(*) FILTER (WHERE e.event_type IN ('BLOG_SCROLL', 'BLOG_READING_TIME'))::int AS "engagedSessions",
        COUNT(*) FILTER (WHERE e.event_type IN ('INTERNAL_LINK_CLICK', 'EXTERNAL_LINK_CLICK'))::int AS "linkClicks",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_CTA_CLICK')::int AS "ctaClicks",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_SIGNUP')::int AS "signups",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_DOWNLOAD')::int AS "downloads",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_PURCHASE')::int AS "purchases",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_SUBSCRIPTION')::int AS "subscriptions",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_SHARE')::int AS "shares",
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_COMMENT')::int AS "comments"
        FROM activity_events e WHERE ${eventClause}`, eventValues),
      pool.query(`SELECT DATE(e.created_at) AS label,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views,
        COUNT(DISTINCT e.metadata->>'visitor_id') FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "uniqueVisitors"
        FROM activity_events e WHERE ${eventClause} GROUP BY DATE(e.created_at) ORDER BY DATE(e.created_at)`, eventValues),
      pool.query(`SELECT b.id, b.title, COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views,
        COUNT(DISTINCT e.metadata->>'visitor_id') FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "uniqueVisitors",
        ROUND(AVG(NULLIF(e.metadata->>'duration_seconds', '')::numeric) FILTER (WHERE e.event_type = 'BLOG_READING_TIME'), 1)::numeric AS "averageReadingTime",
        COUNT(*) FILTER (WHERE e.event_type IN ('INTERNAL_LINK_CLICK', 'EXTERNAL_LINK_CLICK'))::int AS "linkClicks",
        COUNT(*) FILTER (WHERE e.event_type IN ('BLOG_PURCHASE', 'BLOG_SIGNUP', 'BLOG_DOWNLOAD'))::int AS conversions
        FROM blog_drafts b LEFT JOIN activity_events e ON ${blogJoin} = b.id AND ${dateClause}
        WHERE b.status = 'published' GROUP BY b.id, b.title ORDER BY views DESC, b.id DESC LIMIT 25` , values),
      pool.query(`SELECT COALESCE(NULLIF(b.category, ''), 'Uncategorized') AS category, COUNT(DISTINCT b.id)::int AS articles,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views,
        COUNT(DISTINCT e.metadata->>'visitor_id') FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "uniqueVisitors",
        COUNT(*) FILTER (WHERE e.event_type IN ('INTERNAL_LINK_CLICK', 'EXTERNAL_LINK_CLICK'))::int AS "linkClicks",
        COUNT(*) FILTER (WHERE e.event_type IN ('BLOG_PURCHASE', 'BLOG_SIGNUP'))::int AS conversions
        FROM blog_drafts b LEFT JOIN activity_events e ON ${blogJoin} = b.id AND ${dateClause}
        GROUP BY COALESCE(NULLIF(b.category, ''), 'Uncategorized') ORDER BY views DESC`, values),
      pool.query(`SELECT COALESCE(NULLIF(b.author, ''), 'Unknown') AS author, COUNT(DISTINCT b.id)::int AS articles,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views,
        COUNT(DISTINCT e.metadata->>'visitor_id') FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS "uniqueVisitors",
        COUNT(*) FILTER (WHERE e.event_type IN ('INTERNAL_LINK_CLICK', 'EXTERNAL_LINK_CLICK'))::int AS "linkClicks",
        COUNT(*) FILTER (WHERE e.event_type IN ('BLOG_PURCHASE', 'BLOG_SIGNUP'))::int AS conversions
        FROM blog_drafts b LEFT JOIN activity_events e ON ${blogJoin} = b.id AND ${dateClause}
        GROUP BY COALESCE(NULLIF(b.author, ''), 'Unknown') ORDER BY views DESC`, values),
      pool.query(`SELECT b.title AS blog, e.metadata->>'link_text' AS "linkText", e.metadata->>'destination' AS destination,
        CASE WHEN e.event_type = 'INTERNAL_LINK_CLICK' THEN 'Internal' ELSE 'External' END AS "linkType",
        COUNT(*)::int AS clicks, COUNT(DISTINCT e.metadata->>'visitor_id')::int AS "uniqueClickers"
        FROM activity_events e JOIN blog_drafts b ON ${blogJoin} = b.id
        WHERE ${eventClause} AND e.event_type IN ('INTERNAL_LINK_CLICK', 'EXTERNAL_LINK_CLICK')
        GROUP BY b.title, e.metadata->>'link_text', e.metadata->>'destination', e.event_type ORDER BY clicks DESC LIMIT 100`, eventValues),
      pool.query(`SELECT COALESCE(e.metadata->>'source', 'Other') AS source, COUNT(DISTINCT e.metadata->>'visitor_id')::int AS visitors,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views FROM activity_events e WHERE ${eventClause}
        GROUP BY COALESCE(e.metadata->>'source', 'Other') ORDER BY visitors DESC`, eventValues),
      pool.query(`SELECT COALESCE(e.metadata->>'device_type', 'Unknown') AS device, COUNT(DISTINCT e.metadata->>'visitor_id')::int AS visitors,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views FROM activity_events e WHERE ${eventClause}
        GROUP BY COALESCE(e.metadata->>'device_type', 'Unknown') ORDER BY visitors DESC`, eventValues),
      pool.query(`SELECT COALESCE(e.metadata->>'country', 'Unknown') AS country, COUNT(DISTINCT e.metadata->>'visitor_id')::int AS visitors,
        COUNT(*) FILTER (WHERE e.event_type = 'BLOG_VIEW')::int AS views FROM activity_events e WHERE ${eventClause}
        GROUP BY COALESCE(e.metadata->>'country', 'Unknown') ORDER BY visitors DESC LIMIT 100`, eventValues),
      pool.query(`SELECT status, COUNT(*)::int AS count FROM blog_drafts GROUP BY status`)
    ]);
    const summary = overview.rows[0] || {};
    const published = Number(statuses.rows.find((row) => row.status === "published")?.count || 0);
    const drafts = Number(statuses.rows.find((row) => row.status === "draft")?.count || 0);
    const scheduled = Number(statuses.rows.find((row) => row.status === "scheduled")?.count || 0);
    res.json({ overview: { ...summary, publishedBlogs: published, draftBlogs: drafts, scheduledBlogs: scheduled, engagementRate: summary.totalViews ? Number((Number(summary.engagedSessions || 0) / Number(summary.totalViews) * 100).toFixed(2)) : 0 }, timeline: timeline.rows, topBlogs: top.rows, categories: categories.rows, authors: authors.rows, links: links.rows, sources: sources.rows, devices: devices.rows, countries: countries.rows, statuses: statuses.rows });
  } catch (error) {
    console.error("Failed to load blog analytics", error.message || error);
    res.status(500).json({ error: "Failed to load blog analytics" });
  }
});

app.get("/admin/analytics/expired-subscriptions", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const allowedRanges = new Set(["today","yesterday","this_week","this_month","previous_month","this_quarter","previous_quarter","this_year","previous_year","lifetime","24h","7d","30d","90d","custom"]);
    if (!allowedRanges.has(range)) return res.status(400).json({ error: "Invalid expired subscriptions date range" });

    const values = [];
    let dateCondition = "TRUE";
    let previousDateCondition = null;
    if (range === "custom") {
      values.push(fromDate, toDate);
      dateCondition = "cs.custom_end_date >= $1::date AND cs.custom_end_date < ($2::date + INTERVAL '1 day')";
      const start = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      const days = Math.floor((end - start) / 86400000) + 1;
      if (days > 0) {
        const previousEnd = new Date(start); previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
        const previousStart = new Date(start); previousStart.setUTCDate(previousStart.getUTCDate() - days);
        values.push(previousStart.toISOString().slice(0, 10), previousEnd.toISOString().slice(0, 10));
        previousDateCondition = `cs.custom_end_date >= $${values.length - 1}::date AND cs.custom_end_date < ($${values.length}::date + INTERVAL '1 day')`;
      }
    } else if (range !== "lifetime") {
      dateCondition = getAnalyticsDateClause("cs.custom_end_date", range);
      previousDateCondition = ({
        today: "cs.custom_end_date >= CURRENT_DATE - INTERVAL '1 day' AND cs.custom_end_date < CURRENT_DATE",
        yesterday: "cs.custom_end_date >= CURRENT_DATE - INTERVAL '2 days' AND cs.custom_end_date < CURRENT_DATE - INTERVAL '1 day'",
        this_week: "cs.custom_end_date >= date_trunc('week', CURRENT_DATE) - INTERVAL '1 week' AND cs.custom_end_date < date_trunc('week', CURRENT_DATE)",
        this_month: "cs.custom_end_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' AND cs.custom_end_date < date_trunc('month', CURRENT_DATE)",
        previous_month: "cs.custom_end_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' AND cs.custom_end_date < date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'",
        this_quarter: "cs.custom_end_date >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months' AND cs.custom_end_date < date_trunc('quarter', CURRENT_DATE)",
        previous_quarter: "cs.custom_end_date >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '6 months' AND cs.custom_end_date < date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months'",
        this_year: "cs.custom_end_date >= date_trunc('year', CURRENT_DATE) - INTERVAL '1 year' AND cs.custom_end_date < date_trunc('year', CURRENT_DATE)",
        previous_year: "cs.custom_end_date >= date_trunc('year', CURRENT_DATE) - INTERVAL '2 years' AND cs.custom_end_date < date_trunc('year', CURRENT_DATE) - INTERVAL '1 year'",
        "24h": "cs.custom_end_date >= CURRENT_TIMESTAMP - INTERVAL '48 hours' AND cs.custom_end_date < CURRENT_TIMESTAMP - INTERVAL '24 hours'",
        "7d": "cs.custom_end_date >= CURRENT_DATE - INTERVAL '14 days' AND cs.custom_end_date < CURRENT_DATE - INTERVAL '7 days'",
        "30d": "cs.custom_end_date >= CURRENT_DATE - INTERVAL '60 days' AND cs.custom_end_date < CURRENT_DATE - INTERVAL '30 days'",
        "90d": "cs.custom_end_date >= CURRENT_DATE - INTERVAL '180 days' AND cs.custom_end_date < CURRENT_DATE - INTERVAL '90 days'"
      }[range] || null);
    }
    const baseWhere = `
      LOWER(COALESCE(cs.status, '')) IN ('active','completed','expired')
      AND cs.custom_end_date IS NOT NULL
      AND cs.custom_end_date < CURRENT_DATE
      AND NOT (
        CASE WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
          THEN (cs.custom_permissions->>'download_limit')::int ELSE NULL END > 0
        AND COALESCE(download_usage.used_downloads, 0) >=
        CASE WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
          THEN (cs.custom_permissions->>'download_limit')::int ELSE NULL END
      )`;
    const query = `
      SELECT cs.id,
        COALESCE(NULLIF(BTRIM(cs.customer_name),''),NULLIF(BTRIM(u.username),''),'Unknown') AS "subscriberName",
        COALESCE(NULLIF(BTRIM(u.email),''),'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(cs.base_plan),''),'Custom Subscription') AS "planName",
        COALESCE(NULLIF(BTRIM(cs.custom_duration),''),'Unknown') AS "planDuration",
        cs.custom_start_date AS "startDate", cs.custom_end_date AS "endDate", cs.created_at AS "createdAt",
        COALESCE(subscription_order.created_at, cs.created_at) AS "purchaseDate",
        COALESCE(NULLIF(BTRIM(subscription_order.payment_method),''),'Unknown') AS "paymentMethod",
        COALESCE(download_usage.used_downloads,0)::int AS "usedDownloads",
        CASE WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
          THEN (cs.custom_permissions->>'download_limit')::int ELSE NULL END AS "downloadLimit",
        CASE WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
          THEN (cs.custom_pricing->>'amount')::numeric ELSE 0::numeric END AS amount,
        COALESCE(NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')),''),NULLIF(UPPER(BTRIM(subscription_order.currency)),''),'INR') AS currency
      FROM custom_subscriptions cs
      LEFT JOIN users u ON u.id=cs.customer_id
      LEFT JOIN orders subscription_order ON subscription_order.id=CASE WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$' THEN (cs.custom_pricing->>'orderId')::int ELSE NULL END
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads FROM downloads dl
        WHERE dl.user_id=cs.customer_id AND dl.subscription_id=cs.id
      ) download_usage ON TRUE
      WHERE ${baseWhere} AND ${dateCondition}
      ORDER BY cs.custom_end_date DESC NULLS LAST, cs.id DESC`;
    const previousQuery = previousDateCondition ? `
      SELECT COUNT(*)::int AS total
      FROM custom_subscriptions cs
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads FROM downloads dl
        WHERE dl.user_id=cs.customer_id AND dl.subscription_id=cs.id
      ) download_usage ON TRUE
      WHERE ${baseWhere} AND ${previousDateCondition}` : null;
    const [result, previous] = await Promise.all([
      pool.query(query, values),
      previousQuery ? pool.query(previousQuery, values) : Promise.resolve({ rows: [{ total: null }] })
    ]);
    res.json({ subscribers: result.rows, total: result.rows.length,
      previousTotal: previous.rows[0]?.total == null ? null : Number(previous.rows[0].total),
      range, startDate: range === "custom" ? fromDate : null, endDate: range === "custom" ? toDate : null });
  } catch (error) {
    console.error("Failed to load expired subscribers", error.message || error);
    res.status(500).json({ error: "Failed to load expired subscribers" });
  }
});

app.get("/admin/analytics/cancellations", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const allowedRanges = new Set(["today","yesterday","this_week","this_month","previous_month","this_quarter","previous_quarter","this_year","previous_year","lifetime","24h","7d","30d","90d","custom"]);
    if (!allowedRanges.has(range)) return res.status(400).json({ error: "Invalid cancellations date range" });
    const values = [];
    let dateCondition = "TRUE";
    let previousDateCondition = null;
    if (range === "custom") {
      values.push(fromDate, toDate);
      dateCondition = "ae.created_at >= $1::date AND ae.created_at < ($2::date + INTERVAL '1 day')";
      const start = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      const days = Math.floor((end - start) / 86400000) + 1;
      if (days > 0) {
        const previousEnd = new Date(start); previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
        const previousStart = new Date(start); previousStart.setUTCDate(previousStart.getUTCDate() - days);
        values.push(previousStart.toISOString().slice(0,10), previousEnd.toISOString().slice(0,10));
        previousDateCondition = "ae.created_at >= $1::date AND ae.created_at < ($2::date + INTERVAL '1 day')";
      }
    } else if (range !== "lifetime") {
      dateCondition = getAnalyticsDateClause("ae.created_at", range);
      previousDateCondition = ({
        today:"ae.created_at >= CURRENT_DATE-INTERVAL '1 day' AND ae.created_at<CURRENT_DATE",
        yesterday:"ae.created_at >= CURRENT_DATE-INTERVAL '2 days' AND ae.created_at<CURRENT_DATE-INTERVAL '1 day'",
        this_week:"ae.created_at >= date_trunc('week',CURRENT_DATE)-INTERVAL '1 week' AND ae.created_at<date_trunc('week',CURRENT_DATE)",
        this_month:"ae.created_at >= date_trunc('month',CURRENT_DATE)-INTERVAL '1 month' AND ae.created_at<date_trunc('month',CURRENT_DATE)",
        previous_month:"ae.created_at >= date_trunc('month',CURRENT_DATE)-INTERVAL '2 months' AND ae.created_at<date_trunc('month',CURRENT_DATE)-INTERVAL '1 month'",
        this_quarter:"ae.created_at >= date_trunc('quarter',CURRENT_DATE)-INTERVAL '3 months' AND ae.created_at<date_trunc('quarter',CURRENT_DATE)",
        previous_quarter:"ae.created_at >= date_trunc('quarter',CURRENT_DATE)-INTERVAL '6 months' AND ae.created_at<date_trunc('quarter',CURRENT_DATE)-INTERVAL '3 months'",
        this_year:"ae.created_at >= date_trunc('year',CURRENT_DATE)-INTERVAL '1 year' AND ae.created_at<date_trunc('year',CURRENT_DATE)",
        previous_year:"ae.created_at >= date_trunc('year',CURRENT_DATE)-INTERVAL '2 years' AND ae.created_at<date_trunc('year',CURRENT_DATE)-INTERVAL '1 year'",
        "24h":"ae.created_at >= CURRENT_TIMESTAMP-INTERVAL '48 hours' AND ae.created_at<CURRENT_TIMESTAMP-INTERVAL '24 hours'",
        "7d":"ae.created_at >= CURRENT_DATE-INTERVAL '14 days' AND ae.created_at<CURRENT_DATE-INTERVAL '7 days'",
        "30d":"ae.created_at >= CURRENT_DATE-INTERVAL '60 days' AND ae.created_at<CURRENT_DATE-INTERVAL '30 days'",
        "90d":"ae.created_at >= CURRENT_DATE-INTERVAL '180 days' AND ae.created_at<CURRENT_DATE-INTERVAL '90 days'"
      }[range] || null);
    }
    const actor = await pool.query(
      "SELECT username, role FROM users WHERE id = $1",
      [req.user?.id || null]
    );
    const actorUsername = String(actor.rows[0]?.username || "").trim() || "Administrator";
    const actorRole = String(actor.rows[0]?.role || "").trim() || "Super Admin";
    const mainDateValues = values.slice(0, range === "custom" ? 2 : 0);
    const actorUsernamePlaceholder = mainDateValues.length + 1;
    const actorRolePlaceholder = mainDateValues.length + 2;
    const queryValues = [...mainDateValues, actorUsername, actorRole];
    const query = `
      SELECT ae.id, ae.created_at AS "cancellationDate", ae.subscription_id AS "subscriptionId",
        COALESCE(NULLIF(BTRIM(u.username),''),NULLIF(BTRIM(cs.customer_name),''),'Unknown') AS "subscriberName",
        COALESCE(NULLIF(BTRIM(u.email),''),'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(cs.base_plan),''),NULLIF(BTRIM(ae.metadata->>'plan'),''),'Custom Subscription') AS "planName",
        COALESCE(NULLIF(BTRIM(cs.custom_duration),''),'Unknown') AS "planDuration",
        cs.custom_start_date AS "startDate", cs.custom_end_date AS "endDate",
        COALESCE(subscription_order.created_at, cs.created_at) AS "purchaseDate",
        CASE
          WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (cs.custom_permissions->>'download_limit')::int
          ELSE NULL
        END AS "downloadLimit",
        COALESCE(download_usage.used_downloads, 0)::int AS "usedDownloads",
        COALESCE(NULLIF(BTRIM(ae.metadata->>'status'),''),'revoked') AS "currentStatus",
        COALESCE(NULLIF(BTRIM(ae.metadata->>'previous_status'),''),'active') AS "previousStatus",
        COALESCE(NULLIF(BTRIM(subscription_order.payment_method),''),'Unknown') AS "paymentMethod",
        COALESCE(
          NULLIF(BTRIM(ae.metadata->>'revoked_by'), ''),
          NULLIF(BTRIM(ae.metadata->>'admin_username'), ''),
          NULLIF(BTRIM(ae.metadata->>'actor_username'), ''),
          $${actorUsernamePlaceholder}::text
        ) AS "revokedBy",
        COALESCE(
          NULLIF(BTRIM(ae.metadata->>'admin_username'), ''),
          NULLIF(BTRIM(ae.metadata->>'revoked_by'), ''),
          NULLIF(BTRIM(ae.metadata->>'actor_username'), ''),
          $${actorUsernamePlaceholder}::text
        ) AS "adminUsername",
        COALESCE(
          NULLIF(BTRIM(ae.metadata->>'revoked_by_role'), ''),
          $${actorRolePlaceholder}::text
        ) AS "revokedByRole",
        ae.description, ae.metadata
      FROM activity_events ae
      LEFT JOIN users u ON u.id=ae.user_id
      LEFT JOIN custom_subscriptions cs ON cs.id=ae.subscription_id
      LEFT JOIN orders subscription_order ON subscription_order.id=CASE WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$' THEN (cs.custom_pricing->>'orderId')::int ELSE NULL END
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads
        FROM downloads dl
        WHERE dl.user_id = cs.customer_id
          AND dl.subscription_id = cs.id
      ) download_usage ON TRUE
      WHERE ae.event_type='SUBSCRIPTION_CANCELLED' AND ${dateCondition}
      ORDER BY ae.created_at DESC, ae.id DESC`;
    const previousQuery = previousDateCondition ? `
      SELECT COUNT(*)::int AS total FROM activity_events ae
      WHERE ae.event_type='SUBSCRIPTION_CANCELLED' AND ${previousDateCondition}` : null;
    const previousValues = values.slice(2);
    const [result, previous] = await Promise.all([
      pool.query(query, queryValues),
      previousQuery ? pool.query(previousQuery, previousValues) : Promise.resolve({ rows: [{ total: null }] })
    ]);
    res.json({ cancellations: result.rows, total: result.rows.length,
      previousTotal: previous.rows[0]?.total == null ? null : Number(previous.rows[0].total),
      range, startDate: range === "custom" ? fromDate : null, endDate: range === "custom" ? toDate : null });
  } catch (error) {
    console.error("Failed to load cancellations", error);
    res.status(500).json({ error: "Failed to load cancellations" });
  }
});

app.get("/admin/analytics/renewals", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const allowedRanges = new Set(["today","yesterday","this_week","this_month","previous_month","this_quarter","previous_quarter","this_year","previous_year","lifetime","24h","7d","30d","90d","custom"]);
    if (!allowedRanges.has(range)) return res.status(400).json({ error: "Invalid renewals date range" });
    const values = [];
    let dateCondition = "TRUE";
    let previousDateCondition = null;
    if (range === "custom") {
      values.push(fromDate, toDate);
      dateCondition = "renewal.created_at >= $1::date AND renewal.created_at < ($2::date + INTERVAL '1 day')";
      const start = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      const days = Math.floor((end - start) / 86400000) + 1;
      if (days > 0) {
        const previousEnd = new Date(start); previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
        const previousStart = new Date(start); previousStart.setUTCDate(previousStart.getUTCDate() - days);
        values.push(previousStart.toISOString().slice(0, 10), previousEnd.toISOString().slice(0, 10));
        previousDateCondition = `renewal.created_at >= $${values.length - 1}::date AND renewal.created_at < ($${values.length}::date + INTERVAL '1 day')`;
      }
    } else if (range !== "lifetime") {
      dateCondition = getAnalyticsDateClause("cs.created_at", range).replace(/\bcs\.created_at\b/g, "renewal.created_at");
      previousDateCondition = ({
        today:"renewal.created_at >= CURRENT_DATE-INTERVAL '1 day' AND renewal.created_at<CURRENT_DATE",
        yesterday:"renewal.created_at >= CURRENT_DATE-INTERVAL '2 days' AND renewal.created_at<CURRENT_DATE-INTERVAL '1 day'",
        this_week:"renewal.created_at >= date_trunc('week',CURRENT_DATE)-INTERVAL '1 week' AND renewal.created_at<date_trunc('week',CURRENT_DATE)",
        this_month:"renewal.created_at >= date_trunc('month',CURRENT_DATE)-INTERVAL '1 month' AND renewal.created_at<date_trunc('month',CURRENT_DATE)",
        previous_month:"renewal.created_at >= date_trunc('month',CURRENT_DATE)-INTERVAL '2 months' AND renewal.created_at<date_trunc('month',CURRENT_DATE)-INTERVAL '1 month'",
        this_quarter:"renewal.created_at >= date_trunc('quarter',CURRENT_DATE)-INTERVAL '3 months' AND renewal.created_at<date_trunc('quarter',CURRENT_DATE)",
        previous_quarter:"renewal.created_at >= date_trunc('quarter',CURRENT_DATE)-INTERVAL '6 months' AND renewal.created_at<date_trunc('quarter',CURRENT_DATE)-INTERVAL '3 months'",
        this_year:"renewal.created_at >= date_trunc('year',CURRENT_DATE)-INTERVAL '1 year' AND renewal.created_at<date_trunc('year',CURRENT_DATE)",
        previous_year:"renewal.created_at >= date_trunc('year',CURRENT_DATE)-INTERVAL '2 years' AND renewal.created_at<date_trunc('year',CURRENT_DATE)-INTERVAL '1 year'",
        "24h":"renewal.created_at >= CURRENT_TIMESTAMP-INTERVAL '48 hours' AND renewal.created_at<CURRENT_TIMESTAMP-INTERVAL '24 hours'",
        "7d":"renewal.created_at >= CURRENT_DATE-INTERVAL '14 days' AND renewal.created_at<CURRENT_DATE-INTERVAL '7 days'",
        "30d":"renewal.created_at >= CURRENT_DATE-INTERVAL '60 days' AND renewal.created_at<CURRENT_DATE-INTERVAL '30 days'",
        "90d":"renewal.created_at >= CURRENT_DATE-INTERVAL '180 days' AND renewal.created_at<CURRENT_DATE-INTERVAL '90 days'"
      }[range] || null);
    }
    const query = `
      WITH ranked AS (
        SELECT cs.*, ROW_NUMBER() OVER (PARTITION BY cs.customer_id ORDER BY cs.created_at ASC, cs.id ASC) AS purchase_rank,
          LAG(cs.created_at) OVER (PARTITION BY cs.customer_id ORDER BY cs.created_at ASC, cs.id ASC) AS previous_renewal_at
        FROM custom_subscriptions cs
        WHERE cs.customer_id IS NOT NULL
      )
      SELECT renewal.id, renewal.customer_id,
        COALESCE(NULLIF(BTRIM(renewal.customer_name),''),NULLIF(BTRIM(u.username),''),'Unknown') AS "subscriberName",
        COALESCE(NULLIF(BTRIM(u.email),''),'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(renewal.base_plan),''),'Custom Subscription') AS "planName",
        COALESCE(NULLIF(BTRIM(renewal.custom_duration),''),'Unknown') AS "planDuration",
        renewal.custom_start_date AS "startDate", renewal.custom_end_date AS "endDate",
        renewal.created_at AS "renewalDate", renewal.created_at AS "purchaseDate",
        COALESCE(NULLIF(BTRIM(subscription_order.payment_method),''),NULLIF(BTRIM(payment_record.payment_method),''),NULLIF(BTRIM(payment_record.gateway),''),'Unknown') AS "paymentMethod",
        CASE WHEN renewal.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$' THEN (renewal.custom_pricing->>'amount')::numeric ELSE 0::numeric END AS amount,
        COALESCE(NULLIF(UPPER(BTRIM(renewal.custom_pricing->>'currency')),''),'INR') AS currency,
        renewal.previous_renewal_at AS "previousRenewalAt"
      FROM ranked renewal
      LEFT JOIN users u ON u.id=renewal.customer_id
      LEFT JOIN orders subscription_order ON subscription_order.id=CASE WHEN renewal.custom_pricing->>'orderId' ~ '^[0-9]+$' THEN (renewal.custom_pricing->>'orderId')::int ELSE NULL END
      LEFT JOIN LATERAL (
        SELECT COALESCE(NULLIF(BTRIM(p.response->>'paymentMethod'),''),NULLIF(BTRIM(p.response->>'mode'),''),NULLIF(BTRIM(p.gateway),'')) AS payment_method,NULLIF(BTRIM(p.gateway),'' ) AS gateway
        FROM payments p WHERE p.order_id=subscription_order.id ORDER BY p.id DESC LIMIT 1
      ) payment_record ON TRUE
      WHERE renewal.purchase_rank > 1 AND ${dateCondition}
      ORDER BY renewal.created_at DESC, renewal.id DESC`;
    const previousQuery = previousDateCondition ? `
      WITH ranked AS (
        SELECT cs.*, ROW_NUMBER() OVER (PARTITION BY cs.customer_id ORDER BY cs.created_at ASC, cs.id ASC) AS purchase_rank
        FROM custom_subscriptions cs WHERE cs.customer_id IS NOT NULL
      )
      SELECT COUNT(*)::int AS total FROM ranked renewal
      WHERE renewal.purchase_rank > 1 AND ${previousDateCondition}` : null;
    let dueCondition = "TRUE";
    if (range === "custom") {
      dueCondition = "cs.custom_end_date >= $1::date AND cs.custom_end_date < ($2::date + INTERVAL '1 day')";
    } else if (range !== "lifetime") {
      dueCondition = getAnalyticsDateClause("cs.custom_end_date", range);
    }
    const dueQuery = `
      SELECT
        cs.id,
        COALESCE(NULLIF(BTRIM(cs.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS "subscriberName",
        COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Custom Subscription') AS "planName",
        COALESCE(NULLIF(BTRIM(cs.custom_duration), ''), 'Unknown') AS "planDuration",
        cs.custom_start_date AS "startDate",
        cs.custom_end_date AS "endDate",
        cs.created_at AS "createdAt",
        COALESCE(subscription_order.created_at, cs.created_at) AS "purchaseDate",
        COALESCE(
          NULLIF(BTRIM(subscription_order.payment_method), ''),
          NULLIF(BTRIM(payment_record.payment_method), ''),
          NULLIF(BTRIM(payment_record.gateway), ''),
          CASE WHEN COALESCE(cs.custom_pricing->>'amount', '0') ~ '^[0-9]+([.][0-9]+)?$'
            AND (cs.custom_pricing->>'amount')::numeric = 0 THEN 'Free'
            ELSE NULL
          END,
          CASE WHEN cs.custom_pricing->>'assignedByAdmin' = 'true' THEN 'Admin Assigned'
            ELSE NULL
          END,
          CASE WHEN cs.custom_pricing->>'source' = 'pricing_page' THEN 'Free'
            ELSE NULL
          END,
          'Unknown'
        ) AS "paymentMethod",
        COALESCE(download_usage.used_downloads, 0)::int AS "usedDownloads",
        CASE
          WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (cs.custom_permissions->>'download_limit')::int
          ELSE NULL
        END AS "downloadLimit",
        CASE
          WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
            THEN (cs.custom_pricing->>'amount')::numeric
          ELSE 0::numeric
        END AS amount,
        COALESCE(NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
          NULLIF(UPPER(BTRIM(subscription_order.currency)), ''), 'INR') AS currency
      FROM custom_subscriptions cs
      LEFT JOIN users u ON u.id = cs.customer_id
      LEFT JOIN orders subscription_order
        ON subscription_order.id = CASE
          WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
            THEN (cs.custom_pricing->>'orderId')::int
          ELSE NULL
        END
      LEFT JOIN LATERAL (
        SELECT
          COALESCE(
            NULLIF(BTRIM(p.response->>'paymentMethod'), ''),
            NULLIF(BTRIM(p.response->>'mode'), ''),
            NULLIF(BTRIM(p.gateway), '')
          ) AS payment_method,
          NULLIF(BTRIM(p.gateway), '') AS gateway
        FROM payments p
        WHERE p.order_id = subscription_order.id
        ORDER BY p.id DESC
        LIMIT 1
      ) payment_record ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads
        FROM downloads dl
        WHERE dl.user_id = cs.customer_id
          AND dl.subscription_id = cs.id
      ) download_usage ON TRUE
      WHERE cs.custom_end_date IS NOT NULL
        AND ${dueCondition}
      ORDER BY cs.custom_end_date DESC, cs.id DESC`;
    const [result, previous, due] = await Promise.all([
      pool.query(query, values),
      previousQuery ? pool.query(previousQuery, values) : Promise.resolve({ rows: [{ total: null }] }),
      pool.query(dueQuery, values.slice(0, range === "custom" ? 2 : 0))
    ]);
    res.json({ renewals: result.rows, total: result.rows.length,
      dueSubscriptions: due.rows,
      dueTotal: due.rows.length,
      previousTotal: previous.rows[0]?.total == null ? null : Number(previous.rows[0].total),
      range, startDate: range === "custom" ? fromDate : null, endDate: range === "custom" ? toDate : null });
  } catch (error) {
    console.error("Failed to load renewals", error.message || error);
    res.status(500).json({ error: "Failed to load renewals" });
  }
});

app.get("/admin/analytics/completed-subscriptions", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);
    if (!allowedRanges.has(range)) {
      return res.status(400).json({ error: "Invalid completed subscriptions date range" });
    }
    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (range === "custom" && (!isValidDate(fromDate) || !isValidDate(toDate) || fromDate > toDate)) {
      return res.status(400).json({ error: "A valid custom date range is required" });
    }

    const values = [];
    let dateCondition = "TRUE";
    let previousDateCondition = null;
    if (range === "custom") {
      values.push(fromDate, toDate);
      dateCondition = "\"createdAt\" >= $1::date AND \"createdAt\" < ($2::date + INTERVAL '1 day')";
      const start = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      const durationDays = Math.floor((end - start) / 86400000) + 1;
      if (durationDays > 0) {
        const previousEnd = new Date(start);
        previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
        const previousStart = new Date(start);
        previousStart.setUTCDate(previousStart.getUTCDate() - durationDays);
        values.push(previousStart.toISOString().slice(0, 10), previousEnd.toISOString().slice(0, 10));
        previousDateCondition = `"createdAt" >= $${values.length - 1}::date AND "createdAt" < ($${values.length}::date + INTERVAL '1 day')`;
      }
    } else if (range !== "lifetime") {
      dateCondition = getAnalyticsDateClause("cs.created_at", range).replace(/\bcs\.created_at\b/g, '"createdAt"');
      previousDateCondition = ({
        today: "\"createdAt\" >= CURRENT_DATE - INTERVAL '1 day' AND \"createdAt\" < CURRENT_DATE",
        yesterday: "\"createdAt\" >= CURRENT_DATE - INTERVAL '2 days' AND \"createdAt\" < CURRENT_DATE - INTERVAL '1 day'",
        this_week: "\"createdAt\" >= date_trunc('week', CURRENT_DATE) - INTERVAL '1 week' AND \"createdAt\" < date_trunc('week', CURRENT_DATE)",
        this_month: "\"createdAt\" >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' AND \"createdAt\" < date_trunc('month', CURRENT_DATE)",
        previous_month: "\"createdAt\" >= date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' AND \"createdAt\" < date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'",
        this_quarter: "\"createdAt\" >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months' AND \"createdAt\" < date_trunc('quarter', CURRENT_DATE)",
        previous_quarter: "\"createdAt\" >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '6 months' AND \"createdAt\" < date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months'",
        this_year: "\"createdAt\" >= date_trunc('year', CURRENT_DATE) - INTERVAL '1 year' AND \"createdAt\" < date_trunc('year', CURRENT_DATE)",
        previous_year: "\"createdAt\" >= date_trunc('year', CURRENT_DATE) - INTERVAL '2 years' AND \"createdAt\" < date_trunc('year', CURRENT_DATE) - INTERVAL '1 year'",
        "24h": "\"createdAt\" >= CURRENT_TIMESTAMP - INTERVAL '48 hours' AND \"createdAt\" < CURRENT_TIMESTAMP - INTERVAL '24 hours'",
        "7d": "\"createdAt\" >= CURRENT_DATE - INTERVAL '14 days' AND \"createdAt\" < CURRENT_DATE - INTERVAL '7 days'",
        "30d": "\"createdAt\" >= CURRENT_DATE - INTERVAL '60 days' AND \"createdAt\" < CURRENT_DATE - INTERVAL '30 days'",
        "90d": "\"createdAt\" >= CURRENT_DATE - INTERVAL '180 days' AND \"createdAt\" < CURRENT_DATE - INTERVAL '90 days'"
      }[range] || null);
    }

    const query = `
      WITH completed_usage AS (
        SELECT
          cs.id,
          COALESCE(NULLIF(BTRIM(cs.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS "subscriberName",
          COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
          COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Custom Subscription') AS "planName",
          COALESCE(NULLIF(BTRIM(cs.custom_duration), ''), 'Unknown') AS "planDuration",
          cs.custom_start_date AS "startDate",
          cs.custom_end_date AS "endDate",
          cs.created_at AS "createdAt",
          COALESCE(subscription_order.created_at, cs.created_at) AS "purchaseDate",
          COALESCE(
            NULLIF(BTRIM(subscription_order.payment_method), ''),
            NULLIF(BTRIM(payment_record.payment_method), ''),
            NULLIF(BTRIM(payment_record.gateway), ''),
            CASE WHEN COALESCE(cs.custom_pricing->>'amount', '0') ~ '^[0-9]+([.][0-9]+)?$'
              AND (cs.custom_pricing->>'amount')::numeric = 0 THEN 'Free'
              ELSE NULL
            END,
            CASE WHEN cs.custom_pricing->>'assignedByAdmin' = 'true' THEN 'Admin Assigned'
              ELSE NULL
            END,
            CASE WHEN cs.custom_pricing->>'source' = 'pricing_page' THEN 'Free'
              ELSE NULL
            END,
            'Unknown'
          ) AS "paymentMethod",
          LOWER(COALESCE(cs.status, '')) AS status,
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END AS "downloadLimit",
          COALESCE(download_usage.used_downloads, 0)::int AS "usedDownloads",
          download_usage.last_download_at,
          CASE
            WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_pricing->>'amount')::numeric
            ELSE 0::numeric
          END AS amount,
          COALESCE(NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
            NULLIF(UPPER(BTRIM(subscription_order.currency)), ''), 'INR') AS currency
        FROM custom_subscriptions cs
        LEFT JOIN users u ON u.id = cs.customer_id
        LEFT JOIN orders subscription_order
          ON subscription_order.id = CASE
            WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
              THEN (cs.custom_pricing->>'orderId')::int
            ELSE NULL
          END
          OR (
            cs.custom_pricing->>'orderNumber' IS NOT NULL
            AND NULLIF(BTRIM(cs.custom_pricing->>'orderNumber'), '') IS NOT NULL
            AND subscription_order.order_number = NULLIF(BTRIM(cs.custom_pricing->>'orderNumber'), '')
          )
        LEFT JOIN LATERAL (
          SELECT
            COALESCE(
              NULLIF(BTRIM(p.response->>'paymentMethod'), ''),
              NULLIF(BTRIM(p.response->>'mode'), ''),
              NULLIF(BTRIM(p.gateway), '')
            ) AS payment_method,
            NULLIF(BTRIM(p.gateway), '') AS gateway
          FROM payments p
          WHERE p.order_id = subscription_order.id
          ORDER BY p.id DESC
          LIMIT 1
        ) payment_record ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS used_downloads, MAX(dl.downloaded_at) AS last_download_at
          FROM downloads dl
          WHERE dl.user_id = cs.customer_id
            AND dl.subscription_id = cs.id
            AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
            AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
        ) download_usage ON TRUE
        WHERE LOWER(COALESCE(cs.status, '')) IN ('active', 'completed', 'expired')
          AND LOWER(COALESCE(cs.status, '')) = 'completed'
      )
      SELECT * FROM completed_usage
      WHERE ${dateCondition}
      ORDER BY last_download_at DESC NULLS LAST, id DESC
    `;
    const previousCountQuery = previousDateCondition ? `
      WITH completed_usage AS (
        SELECT cs.id,
          cs.created_at AS "createdAt",
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END AS download_limit,
          download_usage.used_downloads,
          download_usage.last_download_at
        FROM custom_subscriptions cs
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS used_downloads, MAX(dl.downloaded_at) AS last_download_at
          FROM downloads dl
          WHERE dl.user_id = cs.customer_id
            AND dl.subscription_id = cs.id
            AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
            AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
        ) download_usage ON TRUE
        WHERE LOWER(COALESCE(cs.status, '')) IN ('active', 'completed', 'expired')
          AND LOWER(COALESCE(cs.status, '')) = 'completed'
      )
      SELECT COUNT(*)::int AS total
      FROM completed_usage
      WHERE ${previousDateCondition}
    ` : null;
    const [result, previousCountResult] = await Promise.all([
      pool.query(query, values),
      previousCountQuery ? pool.query(previousCountQuery, values) : Promise.resolve({ rows: [{ total: null }] })
    ]);
    res.json({
      subscribers: result.rows,
      total: result.rows.length,
      previousTotal: previousCountResult.rows[0]?.total == null ? null : Number(previousCountResult.rows[0].total),
      range,
      startDate: range === "custom" ? fromDate : null,
      endDate: range === "custom" ? toDate : null
    });
  } catch (error) {
    console.error("Failed to load completed subscribers", error.message || error);
    res.status(500).json({ error: "Failed to load completed subscribers" });
  }
});

app.get("/admin/analytics/active-subscriptions", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);
    if (!allowedRanges.has(range)) {
      return res.status(400).json({ error: "Invalid active subscriptions date range" });
    }

    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (range === "custom" && (
      !isValidDate(fromDate) ||
      !isValidDate(toDate) ||
      fromDate > toDate
    )) {
      return res.status(400).json({ error: "A valid custom date range is required" });
    }

    const values = [];
    let dateCondition = "TRUE";
    if (range === "custom") {
      values.push(fromDate, toDate);
      dateCondition = "cs.created_at >= $1::date AND cs.created_at < ($2::date + INTERVAL '1 day')";
    } else if (range !== "lifetime") {
      dateCondition = getAnalyticsDateClause("cs.created_at", range) || "TRUE";
    }

    let previousDateCondition = null;
    if (range === "custom") {
      const start = new Date(`${fromDate}T00:00:00Z`);
      const end = new Date(`${toDate}T00:00:00Z`);
      const durationDays = Math.floor((end - start) / 86400000) + 1;
      if (Number.isFinite(durationDays) && durationDays > 0) {
        const previousEnd = new Date(start);
        previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
        const previousStart = new Date(start);
        previousStart.setUTCDate(previousStart.getUTCDate() - durationDays);
        values.push(previousStart.toISOString().slice(0, 10), previousEnd.toISOString().slice(0, 10));
        previousDateCondition = `cs.created_at >= $${values.length - 1}::date AND cs.created_at < ($${values.length}::date + INTERVAL '1 day')`;
      }
    } else if (range !== "lifetime") {
      previousDateCondition = ({
        today: "cs.created_at >= CURRENT_DATE - INTERVAL '1 day' AND cs.created_at < CURRENT_DATE",
        yesterday: "cs.created_at >= CURRENT_DATE - INTERVAL '2 days' AND cs.created_at < CURRENT_DATE - INTERVAL '1 day'",
        this_week: "cs.created_at >= date_trunc('week', CURRENT_DATE) - INTERVAL '1 week' AND cs.created_at < date_trunc('week', CURRENT_DATE)",
        this_month: "cs.created_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' AND cs.created_at < date_trunc('month', CURRENT_DATE)",
        previous_month: "cs.created_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' AND cs.created_at < date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'",
        this_quarter: "cs.created_at >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months' AND cs.created_at < date_trunc('quarter', CURRENT_DATE)",
        previous_quarter: "cs.created_at >= date_trunc('quarter', CURRENT_DATE) - INTERVAL '6 months' AND cs.created_at < date_trunc('quarter', CURRENT_DATE) - INTERVAL '3 months'",
        this_year: "cs.created_at >= date_trunc('year', CURRENT_DATE) - INTERVAL '1 year' AND cs.created_at < date_trunc('year', CURRENT_DATE)",
        previous_year: "cs.created_at >= date_trunc('year', CURRENT_DATE) - INTERVAL '2 years' AND cs.created_at < date_trunc('year', CURRENT_DATE) - INTERVAL '1 year'",
        "24h": "cs.created_at >= CURRENT_TIMESTAMP - INTERVAL '48 hours' AND cs.created_at < CURRENT_TIMESTAMP - INTERVAL '24 hours'",
        "7d": "cs.created_at >= CURRENT_DATE - INTERVAL '14 days' AND cs.created_at < CURRENT_DATE - INTERVAL '7 days'",
        "30d": "cs.created_at >= CURRENT_DATE - INTERVAL '60 days' AND cs.created_at < CURRENT_DATE - INTERVAL '30 days'",
        "90d": "cs.created_at >= CURRENT_DATE - INTERVAL '180 days' AND cs.created_at < CURRENT_DATE - INTERVAL '90 days'"
      }[range] || null);
    }

    const activeSubscriberQuery = `
      SELECT
        cs.id,
        COALESCE(NULLIF(BTRIM(cs.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS "subscriberName",
        COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Custom Subscription') AS "planName",
        COALESCE(NULLIF(BTRIM(cs.custom_duration), ''), 'Unknown') AS "planDuration",
        cs.custom_start_date AS "startDate",
        cs.custom_end_date AS "endDate",
        cs.created_at AS "createdAt",
        COALESCE(subscription_order.created_at, cs.created_at) AS "purchaseDate",
        COALESCE(
          NULLIF(BTRIM(subscription_order.payment_method), ''),
          NULLIF(BTRIM(payment_record.payment_method), ''),
          NULLIF(BTRIM(payment_record.gateway), ''),
          CASE WHEN COALESCE(cs.custom_pricing->>'amount', '0') ~ '^[0-9]+([.][0-9]+)?$'
            AND (cs.custom_pricing->>'amount')::numeric = 0 THEN 'Free'
            ELSE NULL
          END,
          CASE WHEN cs.custom_pricing->>'assignedByAdmin' = 'true' THEN 'Admin Assigned'
            ELSE NULL
          END,
          CASE WHEN cs.custom_pricing->>'source' = 'pricing_page' THEN 'Free'
            ELSE NULL
          END,
          'Unknown'
        ) AS "paymentMethod",
        LOWER(COALESCE(cs.status, 'active')) AS status,
        CASE
          WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (cs.custom_permissions->>'download_limit')::int
          ELSE NULL
        END AS "downloadLimit",
        COALESCE(download_usage.used_downloads, 0)::int AS "usedDownloads",
        COALESCE(
          NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
          NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
          'INR'
        ) AS currency,
        subscription_order.payment_method,
        CASE
          WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
            THEN (cs.custom_pricing->>'amount')::numeric
          ELSE 0::numeric
        END AS amount
      FROM custom_subscriptions cs
      LEFT JOIN users u ON u.id = cs.customer_id
      LEFT JOIN orders subscription_order
        ON subscription_order.id = CASE
          WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
            THEN (cs.custom_pricing->>'orderId')::int
          ELSE NULL
        END
        OR (
          cs.custom_pricing->>'orderNumber' IS NOT NULL
          AND NULLIF(BTRIM(cs.custom_pricing->>'orderNumber'), '') IS NOT NULL
          AND subscription_order.order_number = NULLIF(BTRIM(cs.custom_pricing->>'orderNumber'), '')
        )
      LEFT JOIN LATERAL (
        SELECT
          COALESCE(
            NULLIF(BTRIM(p.response->>'paymentMethod'), ''),
            NULLIF(BTRIM(p.response->>'mode'), ''),
            NULLIF(BTRIM(p.gateway), '')
          ) AS payment_method,
          NULLIF(BTRIM(p.gateway), '') AS gateway
        FROM payments p
        WHERE p.order_id = subscription_order.id
        ORDER BY p.id DESC
        LIMIT 1
      ) payment_record ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS used_downloads
        FROM downloads dl
        WHERE dl.user_id = cs.customer_id
          AND dl.subscription_id = cs.id
          AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
          AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
      ) download_usage ON TRUE
      WHERE LOWER(COALESCE(cs.status, '')) = 'active'
        AND (cs.custom_start_date IS NULL OR cs.custom_start_date <= CURRENT_DATE)
        AND (cs.custom_end_date IS NULL OR cs.custom_end_date >= CURRENT_DATE)
        AND (
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END IS NULL
          OR
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END < 0
          OR COALESCE(download_usage.used_downloads, 0) <
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END
        )
        AND ${dateCondition}
      ORDER BY cs.created_at DESC
    `;
    const previousCountQuery = previousDateCondition ? `
      SELECT COUNT(*)::int AS total
      FROM custom_subscriptions cs
      WHERE LOWER(COALESCE(cs.status, '')) = 'active'
        AND (cs.custom_start_date IS NULL OR cs.custom_start_date <= CURRENT_DATE)
        AND (cs.custom_end_date IS NULL OR cs.custom_end_date >= CURRENT_DATE)
        AND (
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END IS NULL
          OR CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END < 0
          OR COALESCE((
            SELECT COUNT(*)::int
            FROM downloads dl
            WHERE dl.user_id = cs.customer_id
              AND dl.subscription_id = cs.id
              AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
              AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
          ), 0) <
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::int
            ELSE NULL
          END
        )
        AND ${previousDateCondition}
    ` : null;
    const [result, previousCountResult] = await Promise.all([
      pool.query(activeSubscriberQuery, values),
      previousCountQuery ? pool.query(previousCountQuery, values) : Promise.resolve({ rows: [{ total: null }] })
    ]);

    res.json({
      subscribers: result.rows,
      total: result.rows.length,
      previousTotal: previousCountResult.rows[0]?.total === undefined || previousCountResult.rows[0]?.total === null
        ? null
        : Number(previousCountResult.rows[0].total),
      range,
      startDate: range === "custom" ? fromDate : null,
      endDate: range === "custom" ? toDate : null
    });
  } catch (error) {
    console.error("Failed to load active subscribers", error.message || error);
    res.status(500).json({ error: "Failed to load active subscribers" });
  }
});

app.get("/admin/analytics/monthly-recurring-revenue", verifyAdmin, async (req, res) => {
      try {
        const range = String(req.query.range || "30d").trim();
        const fromDate = String(req.query.from || "").trim();
        const toDate = String(req.query.to || "").trim();
        const allowedRanges = new Set(["today","yesterday","this_week","this_month","previous_month","this_quarter","previous_quarter","this_year","previous_year","lifetime","24h","7d","30d","90d","custom"]);
        if (!allowedRanges.has(range)) return res.status(400).json({ error: "Invalid monthly recurring revenue date range" });

        const values = [];
        let dateCondition = "TRUE";
        if (range === "custom") {
          values.push(fromDate, toDate);
          dateCondition = "cs.created_at >= $1::date AND cs.created_at < ($2::date + INTERVAL '1 day')";
        } else if (range !== "lifetime") {
          dateCondition = getAnalyticsDateClause("cs.created_at", range);
        }

        const query = `
          WITH subscription_usage AS (
            SELECT
              cs.id,
              cs.customer_id,
              LOWER(COALESCE(cs.status, '')) AS status,
              cs.base_plan,
              cs.custom_duration,
              cs.custom_start_date,
              cs.custom_end_date,
              cs.created_at,
              cs.customer_name,
              CASE
                WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
                  THEN (cs.custom_permissions->>'download_limit')::numeric
                ELSE NULL
              END AS download_limit,
              COALESCE(download_usage.used_downloads, 0)::numeric AS used_downloads,
              CASE
                WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
                  THEN (cs.custom_pricing->>'amount')::numeric
                ELSE 0
              END AS amount,
              COALESCE(
                NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
                NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
                'INR'
              ) AS currency,
              subscription_order.payment_method,
              CASE LOWER(cs.custom_duration)
                WHEN 'monthly' THEN 1
                WHEN '3_months' THEN 3
                WHEN '6_months' THEN 6
                WHEN '1_year' THEN 12
                WHEN 'yearly' THEN 12
                ELSE NULL
              END AS duration_months
            FROM custom_subscriptions cs
            LEFT JOIN orders subscription_order
              ON subscription_order.id = CASE
                WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
                  THEN (cs.custom_pricing->>'orderId')::int
                ELSE NULL
              END
            LEFT JOIN LATERAL (
              SELECT COUNT(*)::int AS used_downloads
              FROM downloads dl
              WHERE dl.user_id = cs.customer_id
                AND dl.subscription_id = cs.id
                AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
                AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
            ) download_usage ON TRUE
          )
          SELECT
            cs.id,
            COALESCE(NULLIF(BTRIM(u.username), ''), NULLIF(BTRIM(cs.customer_name), ''), 'Unknown') AS "subscriberName",
            COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
            COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Custom Subscription') AS "planName",
            COALESCE(NULLIF(BTRIM(cs.custom_duration), ''), 'Unknown') AS "planDuration",
            cs.created_at AS "purchaseDate",
            cs.custom_start_date AS "startDate",
            cs.custom_end_date AS "endDate",
            COALESCE(NULLIF(BTRIM(cs.payment_method), ''), 'Unknown') AS "paymentMethod",
            cs.download_limit AS "downloadLimit",
            cs.used_downloads AS "usedDownloads",
            cs.amount,
            cs.currency,
            cs.duration_months AS "durationMonths",
            CASE
              WHEN cs.duration_months > 0 THEN cs.amount / cs.duration_months
              ELSE 0
            END AS "monthlyRecurringRevenue",
            cs.status
          FROM subscription_usage cs
          LEFT JOIN users u ON u.id = cs.customer_id
          WHERE ${dateCondition}
            AND (
              (
                cs.status = 'active'
                AND (cs.custom_start_date IS NULL OR cs.custom_start_date <= CURRENT_DATE)
                AND (cs.custom_end_date IS NULL OR cs.custom_end_date >= CURRENT_DATE)
                AND (
                  cs.download_limit IS NULL
                  OR cs.download_limit < 0
                  OR cs.used_downloads < cs.download_limit
                )
              )
              OR (
                cs.status IN ('active', 'completed', 'expired')
                AND cs.download_limit > 0
                AND cs.used_downloads >= cs.download_limit
              )
            )
            AND cs.duration_months > 0
          ORDER BY cs.created_at DESC, cs.id DESC`;

        const result = await pool.query(query, values);
        res.json({
          subscriptions: result.rows,
          total: result.rows.length,
          range,
          startDate: range === "custom" ? fromDate : null,
          endDate: range === "custom" ? toDate : null
        });
      } catch (error) {
        console.error("Failed to load monthly recurring revenue", error.message || error);
        res.status(500).json({ error: "Failed to load monthly recurring revenue" });
      }
    });

app.get("/admin/analytics/customer-accounts", verifyAdmin, async (req, res) => {
  try {
    const scope = String(req.query.scope || "").trim();
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const page = Number(req.query.page || 1);
    const pageSize = 20;
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);

    if (!["new", "total", "old", "inactive"].includes(scope)) {
      return res.status(400).json({ error: "Invalid customer account scope" });
    }
    if (!allowedRanges.has(range)) {
      return res.status(400).json({ error: "Invalid customer account date range" });
    }
    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Invalid customer account page" });
    }

    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (scope !== "total" && range === "custom" && (
      !isValidDate(fromDate) ||
      !isValidDate(toDate) ||
      fromDate > toDate
    )) {
      return res.status(400).json({ error: "A valid custom date range is required" });
    }

    const values = [];
    const conditions = ["u.role ILIKE 'customer'"];
    if (scope === "new") {
      if (range === "custom") {
        values.push(fromDate, toDate);
        conditions.push(`u.created_at >= $1::date AND u.created_at < ($2::date + INTERVAL '1 day')`);
      } else {
        conditions.push(getAnalyticsDateClause("u.created_at", range) || "TRUE");
      }
    } else if (scope === "old") {
      if (range === "lifetime") {
        conditions.push("FALSE");
      } else if (range === "custom") {
        values.push(fromDate);
        conditions.push("u.created_at < $1::date");
      } else {
        conditions.push(`u.created_at < ${getAnalyticsDateRangeStartExpression(range)}`);
      }
    } else if (scope === "inactive") {
      conditions.push("(u.last_login_at IS NULL OR u.last_login_at < CURRENT_TIMESTAMP - INTERVAL '90 days')");
    }

    const where = conditions.join(" AND ");
    const [countResult, customersResult] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM users u WHERE ${where}`, values),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(u.username), ''), NULLIF(BTRIM(u.full_name), ''), 'Unknown') AS "userName",
          COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS "email",
          u.created_at AS "createdAt",
          u.last_login_at AS "lastLoginAt",
          GREATEST(
            EXTRACT(DAY FROM (CURRENT_TIMESTAMP - u.created_at))::int,
            0
          ) AS "daysSinceCreated"
        FROM users u
        WHERE ${where}
        ORDER BY u.created_at DESC NULLS LAST, u.id DESC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}
      `, [...values, pageSize, (page - 1) * pageSize])
    ]);
    const total = Number(countResult.rows[0]?.total || 0);

    res.json({
      customers: customersResult.rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error("Failed to load customer account details", error.message || error);
    res.status(500).json({ error: "Failed to load customer account details" });
  }
});

app.get("/admin/analytics/top-upload-contributors", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const search = String(req.query.search || "").trim().slice(0, 100);
    const page = Number(req.query.page || 1);
    const pageSize = 20;
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);

    if (!allowedRanges.has(range)) {
      return res.status(400).json({ error: "Invalid contributor date range" });
    }
    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Invalid contributor page" });
    }
    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (range === "custom" && (
      !isValidDate(fromDate) ||
      !isValidDate(toDate) ||
      fromDate > toDate
    )) {
      return res.status(400).json({ error: "A valid custom date range is required" });
    }

    const values = [];
    let uploadDateClause = "";
    if (range === "custom") {
      values.push(fromDate, toDate);
      uploadDateClause = "AND i.created_at >= $1::date AND i.created_at < ($2::date + INTERVAL '1 day')";
    } else if (range !== "lifetime") {
      uploadDateClause = `AND ${getAnalyticsDateClause("i.created_at", range)}`;
    }

    const searchValues = [...values];
    let searchClause = "";
    if (search) {
      searchValues.push(`%${search}%`);
      const searchParameter = `$${searchValues.length}`;
      searchClause = `AND (
        COALESCE(u.id, i.uploaded_by)::text ILIKE ${searchParameter} OR
        COALESCE(NULLIF(BTRIM(u.full_name), ''), NULLIF(BTRIM(i.uploaded_by_name), ''), CASE WHEN u.id IS NULL THEN 'Former contributor #' || i.uploaded_by::text ELSE '' END, '') ILIKE ${searchParameter} OR
        COALESCE(NULLIF(BTRIM(u.username), ''), CASE WHEN u.id IS NULL THEN 'Deleted account' ELSE '' END) ILIKE ${searchParameter} OR
        COALESCE(u.email, '') ILIKE ${searchParameter} OR
        COALESCE(u.status, CASE WHEN u.id IS NULL THEN 'deleted' ELSE '' END, '') ILIKE ${searchParameter}
      )`;
    }

    const rankedQuery = `
      WITH ranked_uploads AS (
        SELECT
          COALESCE(u.id, i.uploaded_by) AS id,
          CASE WHEN u.id IS NULL
            THEN CONCAT(COALESCE(NULLIF(BTRIM(i.uploaded_by_name), ''), 'Former contributor #' || i.uploaded_by::text), ' (Deleted account)')
            ELSE COALESCE(NULLIF(BTRIM(u.full_name), ''), 'Unknown')
          END AS "fullName",
          COALESCE(NULLIF(BTRIM(u.username), ''), CASE WHEN u.id IS NULL THEN 'Deleted account' ELSE 'Unknown' END) AS username,
          COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
          CASE WHEN u.id IS NULL THEN 'deleted' ELSE COALESCE(NULLIF(BTRIM(u.status), ''), 'Unknown') END AS status,
          u.last_login_at AS "lastLoginAt",
          COUNT(i.id)::int AS uploads,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live'))::int AS approved,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'rejected')::int AS rejected
        FROM images i
        LEFT JOIN users u ON i.uploaded_by = u.id
        WHERE i.uploaded_by IS NOT NULL
          AND (
            u.role ILIKE 'contributor'
            OR (u.id IS NULL AND COALESCE(NULLIF(BTRIM(i.uploaded_by_role), ''), 'contributor') ILIKE 'contributor')
          )
          ${uploadDateClause}
        ${searchClause}
        GROUP BY i.uploaded_by, i.uploaded_by_name, i.uploaded_by_role, u.id, u.full_name, u.username, u.email, u.status, u.last_login_at
      )
      SELECT * FROM ranked_uploads
    `;

    const [countResult, contributorsResult, totalsResult] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM (${rankedQuery}) ranked`, searchValues),
      pool.query(`
        ${rankedQuery}
        ORDER BY uploads DESC, username ASC
        LIMIT $${searchValues.length + 1} OFFSET $${searchValues.length + 2}
      `, [...searchValues, pageSize, (page - 1) * pageSize]),
      pool.query(`
        SELECT
          COALESCE(SUM(uploads), 0)::int AS "totalUploads",
          COALESCE(SUM(approved), 0)::int AS "approvedUploads",
          COALESCE(SUM(rejected), 0)::int AS "rejectedUploads"
        FROM (${rankedQuery}) ranked
      `, searchValues)
    ]);
    const total = Number(countResult.rows[0]?.total || 0);

    res.json({
      contributors: contributorsResult.rows,
      totals: {
        totalUploads: Number(totalsResult.rows[0]?.totalUploads || 0),
        approvedUploads: Number(totalsResult.rows[0]?.approvedUploads || 0),
        rejectedUploads: Number(totalsResult.rows[0]?.rejectedUploads || 0)
      },
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error("Failed to load top upload contributor details", error.message || error);
    res.status(500).json({ error: "Failed to load top upload contributor details" });
  }
});

app.get("/admin/analytics/inactive-contributors", verifyAdmin, async (req, res) => {
  try {
    const search = String(req.query.search || "").trim().slice(0, 100);
    const values = [];
    const conditions = [
      "u.role ILIKE 'contributor'",
      INACTIVE_CONTRIBUTOR_LOGIN_FILTER
    ];
    if (search) {
      values.push(`%${search}%`);
      const parameter = `$${values.length}`;
      conditions.push(`(
        u.id::text ILIKE ${parameter}
        OR COALESCE(u.full_name, '') ILIKE ${parameter}
        OR COALESCE(u.username, '') ILIKE ${parameter}
        OR COALESCE(u.email, '') ILIKE ${parameter}
      )`);
    }

    const result = await pool.query(`
      SELECT
        u.id,
        COALESCE(NULLIF(BTRIM(u.full_name), ''), 'Unknown') AS "fullName",
        COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS username,
        COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
        COALESCE(NULLIF(BTRIM(u.status), ''), 'Unknown') AS status,
        u.created_at AS "createdAt",
        u.last_login_at AS "lastLoginAt",
        COALESCE(upload_stats.total_uploads, 0)::int AS "totalUploads",
        COALESCE(upload_stats.approved_uploads, 0)::int AS "approvedUploads",
        COALESCE(upload_stats.pending_uploads, 0)::int AS "pendingUploads",
        COALESCE(upload_stats.rejected_uploads, 0)::int AS "rejectedUploads"
      FROM users u
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS total_uploads,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live'))::int AS approved_uploads,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'pending')::int AS pending_uploads,
          COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'rejected')::int AS rejected_uploads
        FROM images i
        WHERE i.uploaded_by = u.id
      ) upload_stats ON TRUE
      WHERE ${conditions.join(" AND ")}
      ORDER BY u.created_at DESC NULLS LAST, u.id DESC
    `, values);

    res.json({
      contributors: result.rows,
      total: result.rows.length
    });
  } catch (error) {
    console.error("Failed to load inactive contributor details", error.message || error);
    res.status(500).json({ error: "Failed to load inactive contributor details" });
  }
});

app.get("/admin/analytics/pending-assets", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const search = String(req.query.search || "").trim().slice(0, 100);
    const page = Number(req.query.page || 1);
    const pageSize = 20;
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);
    if (!allowedRanges.has(range) || !Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Invalid pending asset date range or page" });
    }

    const values = [];
    const conditions = ["LOWER(COALESCE(i.status, '')) = 'pending'"];
    if (range === "custom") {
      if (fromDate) {
        values.push(fromDate);
        conditions.push(`i.created_at >= $${values.length}::date`);
      }
      if (toDate) {
        values.push(toDate);
        conditions.push(`i.created_at < ($${values.length}::date + INTERVAL '1 day')`);
      }
      if (!fromDate && !toDate) conditions.push("i.created_at >= CURRENT_DATE - INTERVAL '30 days'");
    } else if (range !== "lifetime") {
      conditions.push(getAnalyticsDateClause("i.created_at", range));
    }
    if (search) {
      values.push(`%${search}%`);
      const parameter = `$${values.length}`;
      conditions.push(`(
        i.id::text ILIKE ${parameter} OR
        COALESCE(i.title, '') ILIKE ${parameter} OR
        COALESCE(i.filename, '') ILIKE ${parameter} OR
        COALESCE(i.collection, '') ILIKE ${parameter} OR
        COALESCE(i.category, '') ILIKE ${parameter} OR
        COALESCE(u.username, '') ILIKE ${parameter} OR
        COALESCE(i.status, '') ILIKE ${parameter}
      )`);
    }

    const where = conditions.join(" AND ");
    const [countResult, assetsResult] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::int AS total
        FROM images i
        LEFT JOIN users u ON u.id = i.uploaded_by
        WHERE ${where}
      `, values),
      pool.query(`
        SELECT
          i.id,
          COALESCE(NULLIF(BTRIM(i.title), ''), 'Untitled') AS title,
          COALESCE(NULLIF(BTRIM(i.filename), ''), 'Unknown') AS filename,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Unassigned') AS collection,
          COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized') AS category,
          COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS username,
          COALESCE(NULLIF(BTRIM(i.status), ''), 'pending') AS status,
          i.created_at AS "uploadedAt"
        FROM images i
        LEFT JOIN users u ON u.id = i.uploaded_by
        WHERE ${where}
        ORDER BY i.created_at DESC NULLS LAST, i.id DESC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}
      `, [...values, pageSize, (page - 1) * pageSize])
    ]);
    const total = Number(countResult.rows[0]?.total || 0);
    res.json({
      assets: assetsResult.rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error("Failed to load pending asset details", error.message || error);
    res.status(500).json({ error: "Failed to load pending asset details" });
  }
});

app.get("/admin/analytics/new-contributors", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();
    const search = String(req.query.search || "").trim().slice(0, 100);
    const page = Number(req.query.page || 1);
    const pageSize = 20;
    const allowedRanges = new Set([
      "today", "yesterday", "this_week", "this_month", "previous_month",
      "this_quarter", "previous_quarter", "this_year", "previous_year",
      "lifetime", "24h", "7d", "30d", "90d", "custom"
    ]);

    if (!allowedRanges.has(range)) {
      return res.status(400).json({ error: "Invalid contributor date range" });
    }
    if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Invalid contributor page" });
    }
    const isValidDate = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if (range === "custom" && (
      !isValidDate(fromDate) ||
      !isValidDate(toDate) ||
      fromDate > toDate
    )) {
      return res.status(400).json({ error: "A valid custom date range is required" });
    }

    const values = [];
    const conditions = ["u.role ILIKE 'contributor'"];
    if (range === "custom") {
      values.push(fromDate, toDate);
      conditions.push(`u.created_at >= $1::date AND u.created_at < ($2::date + INTERVAL '1 day')`);
    } else {
      conditions.push(getAnalyticsDateClause("u.created_at", range) || "TRUE");
    }
    if (search) {
      values.push(`%${search}%`);
      const searchParameter = `$${values.length}`;
      conditions.push(`(
        u.id::text ILIKE ${searchParameter} OR
        COALESCE(u.full_name, '') ILIKE ${searchParameter} OR
        COALESCE(u.username, '') ILIKE ${searchParameter} OR
        COALESCE(u.email, '') ILIKE ${searchParameter} OR
        COALESCE(u.status, '') ILIKE ${searchParameter}
      )`);
    }

    const where = conditions.join(" AND ");
    const [countResult, contributorsResult] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM users u WHERE ${where}`, values),
      pool.query(`
        SELECT
          u.id,
          COALESCE(NULLIF(BTRIM(u.full_name), ''), 'Unknown') AS "fullName",
          COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS username,
          COALESCE(NULLIF(BTRIM(u.email), ''), 'Unknown') AS email,
          COALESCE(NULLIF(BTRIM(u.status), ''), 'Unknown') AS status,
          u.created_at AS "createdAt",
          u.last_login_at AS "lastLoginAt",
          COALESCE(upload_stats.total_uploads, 0)::int AS "totalUploads",
          COALESCE(upload_stats.approved_uploads, 0)::int AS "approvedUploads",
          COALESCE(upload_stats.pending_uploads, 0)::int AS "pendingUploads",
          COALESCE(upload_stats.rejected_uploads, 0)::int AS "rejectedUploads"
        FROM users u
        LEFT JOIN LATERAL (
          SELECT
            COUNT(*)::int AS total_uploads,
            COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live'))::int AS approved_uploads,
            COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'pending')::int AS pending_uploads,
            COUNT(*) FILTER (WHERE LOWER(COALESCE(i.status, '')) = 'rejected')::int AS rejected_uploads
          FROM images i
          WHERE i.uploaded_by = u.id
        ) upload_stats ON TRUE
        WHERE ${where}
        ORDER BY u.created_at DESC NULLS LAST, u.id DESC
        LIMIT $${values.length + 1} OFFSET $${values.length + 2}
      `, [...values, pageSize, (page - 1) * pageSize])
    ]);
    const total = Number(countResult.rows[0]?.total || 0);

    res.json({
      contributors: contributorsResult.rows,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    });
  } catch (error) {
    console.error("Failed to load new contributor details", error.message || error);
    res.status(500).json({ error: "Failed to load new contributor details" });
  }
});

app.get("/admin/analytics/dashboard", verifyAdmin, async (req, res) => {
  try {
    const range = String(req.query.range || "30d").trim();
    const region = String(req.query.region || "").trim();
    const segment = String(req.query.segment || "").trim();
    const gateway = String(req.query.gateway || "").trim();
    const fromDate = String(req.query.from || "").trim();
    const toDate = String(req.query.to || "").trim();

    const values = [];
    const filters = [];
    const comparisonFilters = [];

    if (range === "custom") {
      if (fromDate) {
        values.push(fromDate);
        filters.push(`o.created_at >= $${values.length}::date`);
      }
      if (toDate) {
        values.push(toDate);
        filters.push(`o.created_at < ($${values.length}::date + INTERVAL '1 day')`);
      }
      if (!fromDate && !toDate) {
        filters.push(`o.created_at >= CURRENT_DATE - INTERVAL '30 days'`);
      }
    } else {
      const dateClause = getAnalyticsDateClause("o.created_at", range);
      if (dateClause) filters.push(dateClause);
    }

    const regionConditions = {
      US: "(o.customer_country ILIKE 'United States' OR o.customer_country ILIKE 'USA' OR o.customer_country ILIKE 'US')",
      EU: "o.customer_country IN ('United Kingdom','Germany','France','Spain','Italy','Netherlands','Belgium','Sweden','Poland','Austria','Ireland','Denmark','Finland','Portugal','Greece')",
      APAC: "o.customer_country IN ('India','China','Japan','South Korea','Australia','New Zealand','Singapore','Malaysia','Indonesia','Thailand','Philippines','Vietnam')"
    };

    if (region && region !== "All" && regionConditions[region]) {
      filters.push(regionConditions[region]);
      comparisonFilters.push(regionConditions[region]);
    }

    let segmentValueIndex;
    let gatewayValueIndex;
    if (segment && segment !== "All") {
      values.push(segment);
      segmentValueIndex = values.length;
      filters.push(`o.order_type = $${values.length}`);
      comparisonFilters.push(`o.order_type = $${values.length}`);
    }

    if (gateway && gateway !== "All") {
      values.push(gateway);
      gatewayValueIndex = values.length;
      filters.push(`o.payment_gateway ILIKE $${values.length}`);
      comparisonFilters.push(`o.payment_gateway ILIKE $${values.length}`);
    }

    const filterSql = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    let customerDateClause = getAnalyticsDateClause("u.created_at", range) || "TRUE";
    if (range === "custom") {
      const customerDateFilters = [];
      if (fromDate) customerDateFilters.push(`u.created_at >= $1::date`);
      if (toDate) customerDateFilters.push(`u.created_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      customerDateClause = customerDateFilters.length
        ? customerDateFilters.join(" AND ")
        : "u.created_at >= CURRENT_DATE - INTERVAL '30 days'";
    }
    let pendingAssetsDateClause = getAnalyticsDateClause("i.created_at", range) || "TRUE";
    if (range === "custom") {
      const pendingDateFilters = [];
      if (fromDate) pendingDateFilters.push(`i.created_at >= $1::date`);
      if (toDate) pendingDateFilters.push(`i.created_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      pendingAssetsDateClause = pendingDateFilters.length
        ? pendingDateFilters.join(" AND ")
        : "i.created_at >= CURRENT_DATE - INTERVAL '30 days'";
    }
    const featuredAssetsDateColumn = "COALESCE(i.featured_at, i.updated_at)";
    let featuredAssetsDateClause = getAnalyticsDateClause(featuredAssetsDateColumn, range) || "TRUE";
    if (range === "custom") {
      const featuredDateFilters = [];
      if (fromDate) featuredDateFilters.push(`${featuredAssetsDateColumn} >= $1::date`);
      if (toDate) featuredDateFilters.push(`${featuredAssetsDateColumn} < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      featuredAssetsDateClause = featuredDateFilters.length
        ? featuredDateFilters.join(" AND ")
        : `${featuredAssetsDateColumn} >= CURRENT_DATE - INTERVAL '30 days'`;
    }
    const customerRangeStart = getAnalyticsDateRangeStartExpression(range);
    const oldCustomerDateClause = range === "lifetime"
      ? "FALSE"
      : range === "custom"
        ? (fromDate ? "u.created_at < $1::date" : "FALSE")
        : `u.created_at < ${customerRangeStart}`;
    let visitorDateClause = getAnalyticsDateClause("v.visited_at", range) || "TRUE";
    if (range === "custom") {
      const visitorDateFilters = [];
      if (fromDate) visitorDateFilters.push(`v.visited_at >= $1::date`);
      if (toDate) visitorDateFilters.push(`v.visited_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      visitorDateClause = visitorDateFilters.length
        ? visitorDateFilters.join(" AND ")
        : "v.visited_at >= CURRENT_DATE - INTERVAL '30 days'";
    }
    const getSubscriptionDateClause = (column) => {
      if (range !== "custom") return getAnalyticsDateClause(column, range) || "TRUE";
      const dateFilters = [];
      if (fromDate) dateFilters.push(`${column} >= $1::date`);
      if (toDate) dateFilters.push(`${column} < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      return dateFilters.length
        ? dateFilters.join(" AND ")
        : `${column} >= CURRENT_DATE - INTERVAL '30 days'`;
    };
    const subscriptionCreatedDateClause = getSubscriptionDateClause("cs.created_at");
    const subscriptionOrderFilters = [
      subscriptionCreatedDateClause.replace(/\bcs\./g, "subscription.")
    ];
    if (segment && segment !== "All" && segment.toLowerCase() !== "subscription") {
      subscriptionOrderFilters.push("FALSE");
    }
    if (region && region !== "All" && regionConditions[region]) {
      subscriptionOrderFilters.push(regionConditions[region].replace(/\bo\./g, "subscription_order."));
    }
    if (gatewayValueIndex) {
      subscriptionOrderFilters.push(`COALESCE(subscription_order.payment_gateway, subscription_payment.gateway) ILIKE $${gatewayValueIndex}`);
    }
    const subscriptionOrderFilterSql = `WHERE ${subscriptionOrderFilters.join(" AND ")}`;
    const subscriptionOrderDateClause = getSubscriptionDateClause("subscription_order.created_at");
    const subscriptionUsageCreatedDateClause = getSubscriptionDateClause("subscription_usage.created_at");
    const subscriptionEndDateClause = getSubscriptionDateClause("subscription_usage.custom_end_date");
    const subscriptionCompletionDateClause = getSubscriptionDateClause("subscription_usage.last_download_at");
    const subscriptionCancellationDateClause = getSubscriptionDateClause("ae.created_at");
    const subscriptionDownloadDateClause = getSubscriptionDateClause("subscription_download.downloaded_at");
    const subscriptionUsageCte = `
      WITH subscription_usage AS (
        SELECT
          cs.id,
          LOWER(COALESCE(cs.status, '')) AS status,
          cs.custom_start_date,
          cs.custom_end_date,
          cs.created_at,
          CASE
            WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_permissions->>'download_limit')::numeric
            ELSE NULL
          END AS download_limit,
          COALESCE(subscription_downloads.used_downloads, 0)::numeric AS used_downloads,
          subscription_downloads.last_download_at,
          CASE
            WHEN cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
              THEN (cs.custom_pricing->>'amount')::numeric
            ELSE 0
          END AS amount,
          COALESCE(
            NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
            NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
            'INR'
          ) AS currency,
          subscription_order.exchange_rate,
          CASE LOWER(cs.custom_duration)
            WHEN 'monthly' THEN 1
            WHEN '3_months' THEN 3
            WHEN '6_months' THEN 6
            WHEN '1_year' THEN 12
            WHEN 'yearly' THEN 12
            ELSE NULL
          END AS duration_months
        FROM custom_subscriptions cs
        LEFT JOIN orders subscription_order
          ON subscription_order.id = CASE
            WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
              THEN (cs.custom_pricing->>'orderId')::int
            ELSE NULL
          END
        LEFT JOIN LATERAL (
          SELECT
            COUNT(*)::int AS used_downloads,
            MAX(dl.downloaded_at) AS last_download_at
          FROM downloads dl
          WHERE dl.user_id = cs.customer_id
            AND dl.subscription_id = cs.id
            AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
            AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
        ) subscription_downloads ON TRUE
      )
    `;
    const subscriptionRunRateEligibleClause = `(
      (
        status = 'active'
        AND (custom_start_date IS NULL OR custom_start_date <= CURRENT_DATE)
        AND (custom_end_date IS NULL OR custom_end_date >= CURRENT_DATE)
        AND (
          download_limit IS NULL
          OR download_limit < 0
          OR used_downloads < download_limit
        )
      )
      OR (
        status IN ('active', 'completed', 'expired')
        AND download_limit > 0
        AND used_downloads >= download_limit
      )
    )`;
    const subscriptionPlanRunRateEligibleClause = `(
      (
        subscription_usage.status = 'active'
        AND (subscription_usage.custom_start_date IS NULL OR subscription_usage.custom_start_date <= CURRENT_DATE)
        AND (subscription_usage.custom_end_date IS NULL OR subscription_usage.custom_end_date >= CURRENT_DATE)
        AND (
          subscription_usage.download_limit IS NULL
          OR subscription_usage.download_limit < 0
          OR subscription_usage.used_downloads < subscription_usage.download_limit
        )
      )
      OR (
        subscription_usage.status IN ('active', 'completed', 'expired')
        AND subscription_usage.download_limit > 0
        AND subscription_usage.used_downloads >= subscription_usage.download_limit
      )
    )`;
    const subscriptionPlanPaidOrderClause = `(
      LOWER(COALESCE(subscription_order.order_status, '')) IN ('completed', 'paid')
      OR LOWER(COALESCE(subscription_order.payment_status, '')) = 'paid'
      OR subscription_payment.id IS NOT NULL
    )`;
    const subscriptionGeographyFilters = [
      subscriptionOrderDateClause,
      "LOWER(COALESCE(subscription_order.order_type, '')) = 'subscription'"
    ];
    const allOrdersGeographyFilters = [subscriptionOrderDateClause];
    if (segment && segment !== "All" && segment.toLowerCase() !== "subscription") {
      subscriptionGeographyFilters.push("FALSE");
    }
    if (segment && segment !== "All") {
      allOrdersGeographyFilters.push(
        segment.toLowerCase() === "subscription"
          ? "LOWER(COALESCE(subscription_order.order_type, '')) IN ('subscription', 'subscription_download')"
          : "LOWER(COALESCE(subscription_order.order_type, '')) NOT IN ('subscription', 'subscription_download')"
      );
    }
    if (region && region !== "All" && regionConditions[region]) {
      const regionFilter = regionConditions[region]
        .replace(
          /\bo\.customer_country\b/g,
          "COALESCE(NULLIF(BTRIM(subscription_order.customer_country), ''), NULLIF(BTRIM(subscription_customer.country), ''))"
        )
        .replace(/\bo\./g, "subscription_order.");
      subscriptionGeographyFilters.push(regionFilter);
      allOrdersGeographyFilters.push(regionFilter);
    }
    if (gatewayValueIndex) {
      const gatewayFilter = `COALESCE(subscription_order.payment_gateway, subscription_payment.gateway) ILIKE $${gatewayValueIndex}`;
      subscriptionGeographyFilters.push(gatewayFilter);
      allOrdersGeographyFilters.push(gatewayFilter);
    }
    const subscriptionGeographyFilterSql = `WHERE ${subscriptionGeographyFilters.join(" AND ")}`;
    const allOrdersGeographyFilterSql = `WHERE ${allOrdersGeographyFilters.join(" AND ")}`;
    const subscriptionPlanCustomerIdentityLateralJoin = `
      LEFT JOIN LATERAL (
        SELECT COALESCE(
          CASE
            WHEN NULLIF(LOWER(BTRIM(COALESCE(cs.customer_email, subscription_customer.email))), '') IS NOT NULL
              THEN 'email:' || LOWER(BTRIM(COALESCE(cs.customer_email, subscription_customer.email)))
          END,
          CASE
            WHEN COALESCE(cs.customer_id, subscription_order.customer_id) IS NOT NULL
              THEN 'id:' || COALESCE(cs.customer_id, subscription_order.customer_id)::text
          END,
          CASE
            WHEN NULLIF(LOWER(BTRIM(COALESCE(cs.customer_name, subscription_customer.username))), '') IS NOT NULL
              THEN 'name:' || LOWER(BTRIM(COALESCE(cs.customer_name, subscription_customer.username)))
          END
        ) AS identity
      ) subscription_customer_identity ON TRUE
    `;
    const subscriptionPlanCustomerIdentityJoin = `
      LEFT JOIN users subscription_customer
        ON subscription_customer.id = COALESCE(cs.customer_id, subscription_order.customer_id)
      ${subscriptionPlanCustomerIdentityLateralJoin}
    `;

    const downloadFilters = [];
    if (range === "custom") {
      if (fromDate) downloadFilters.push(`d.downloaded_at >= $1::date`);
      if (toDate) downloadFilters.push(`d.downloaded_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      if (!fromDate && !toDate) downloadFilters.push(`d.downloaded_at >= CURRENT_DATE - INTERVAL '30 days'`);
    } else {
      const dateClause = getAnalyticsDateClause("d.downloaded_at", range);
      if (dateClause) downloadFilters.push(dateClause);
    }
    if (region && region !== "All" && regionConditions[region]) {
      downloadFilters.push(regionConditions[region]);
    }
    if (segmentValueIndex) downloadFilters.push(`o.order_type = $${segmentValueIndex}`);
    if (gatewayValueIndex) downloadFilters.push(`o.payment_gateway ILIKE $${gatewayValueIndex}`);
    const downloadFilterSql = downloadFilters.length ? `WHERE ${downloadFilters.join(" AND ")}` : "";
    const trendingAssetsDateFilters = [];
    if (range === "custom") {
      if (fromDate) trendingAssetsDateFilters.push("trending_download.downloaded_at >= $1::date");
      if (toDate) trendingAssetsDateFilters.push(`trending_download.downloaded_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')`);
      if (!fromDate && !toDate) {
        trendingAssetsDateFilters.push("trending_download.downloaded_at >= CURRENT_DATE - INTERVAL '30 days'");
      }
    } else {
      const dateClause = getAnalyticsDateClause("d.downloaded_at", range);
      if (dateClause) trendingAssetsDateFilters.push(dateClause.replace(/\bd\./g, "trending_download."));
    }
    const trendingAssetsDateClause = trendingAssetsDateFilters.length
      ? trendingAssetsDateFilters.join(" AND ")
      : "TRUE";

    const currentFinancialYearStart = `(
      CASE
        WHEN EXTRACT(MONTH FROM CURRENT_DATE) >= 4
          THEN make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, 4, 1)
        ELSE make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int - 1, 4, 1)
      END
    )`;
    const currentFinancialQuarterStart = `(date_trunc('quarter', CURRENT_DATE - INTERVAL '3 months') + INTERVAL '3 months')`;
    const previousFinancialYearStart = `(${currentFinancialYearStart} - INTERVAL '1 year')`;
    const previousFinancialYearEnd = `(${currentFinancialYearStart} - INTERVAL '1 day')`;
    const orderMetricPeriods = [
      { key: "todaysRevenue", orderCondition: "o.created_at::date = CURRENT_DATE", downloadCondition: "d.downloaded_at::date = CURRENT_DATE", startDate: "CURRENT_DATE", endDate: "CURRENT_DATE" },
      { key: "yesterdaysRevenue", orderCondition: "o.created_at::date = CURRENT_DATE - INTERVAL '1 day'", downloadCondition: "d.downloaded_at::date = CURRENT_DATE - INTERVAL '1 day'", startDate: "CURRENT_DATE - INTERVAL '1 day'", endDate: "CURRENT_DATE - INTERVAL '1 day'" },
      { key: "weeklyRevenue", orderCondition: "o.created_at::date >= date_trunc('week', CURRENT_DATE)::date AND o.created_at::date <= CURRENT_DATE", downloadCondition: "d.downloaded_at::date >= date_trunc('week', CURRENT_DATE)::date AND d.downloaded_at::date <= CURRENT_DATE", startDate: "date_trunc('week', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      { key: "lastWeekRevenue", orderCondition: "o.created_at::date >= (date_trunc('week', CURRENT_DATE)::date - 7) AND o.created_at::date < date_trunc('week', CURRENT_DATE)::date", downloadCondition: "d.downloaded_at::date >= (date_trunc('week', CURRENT_DATE)::date - 7) AND d.downloaded_at::date < date_trunc('week', CURRENT_DATE)::date", startDate: "date_trunc('week', CURRENT_DATE) - INTERVAL '7 days'", endDate: "date_trunc('week', CURRENT_DATE) - INTERVAL '1 day'" },
      { key: "monthlyRevenue", orderCondition: "o.created_at >= date_trunc('month', CURRENT_DATE)", downloadCondition: "d.downloaded_at >= date_trunc('month', CURRENT_DATE)", startDate: "date_trunc('month', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      { key: "lastMonthRevenue", orderCondition: "o.created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND o.created_at < date_trunc('month', CURRENT_DATE)", downloadCondition: "d.downloaded_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND d.downloaded_at < date_trunc('month', CURRENT_DATE)", startDate: "date_trunc('month', CURRENT_DATE - INTERVAL '1 month')", endDate: "date_trunc('month', CURRENT_DATE) - INTERVAL '1 day'" },
      { key: "yearlyRevenue", orderCondition: `o.created_at::date >= ${currentFinancialYearStart} AND o.created_at::date <= CURRENT_DATE`, downloadCondition: `d.downloaded_at::date >= ${currentFinancialYearStart} AND d.downloaded_at::date <= CURRENT_DATE`, startDate: currentFinancialYearStart, endDate: "CURRENT_DATE" },
      { key: "lastYearRevenue", orderCondition: `o.created_at >= ${previousFinancialYearStart} AND o.created_at < ${currentFinancialYearStart}`, downloadCondition: `d.downloaded_at >= ${previousFinancialYearStart} AND d.downloaded_at < ${currentFinancialYearStart}`, startDate: previousFinancialYearStart, endDate: previousFinancialYearEnd }
    ];
    const selectedDateRangePresets = {
      today: { startDate: "CURRENT_DATE", endDate: "CURRENT_DATE" },
      yesterday: { startDate: "CURRENT_DATE - INTERVAL '1 day'", endDate: "CURRENT_DATE - INTERVAL '1 day'" },
      this_week: { startDate: "date_trunc('week', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      this_month: { startDate: "date_trunc('month', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      previous_month: { startDate: "date_trunc('month', CURRENT_DATE - INTERVAL '1 month')", endDate: "date_trunc('month', CURRENT_DATE) - INTERVAL '1 day'" },
      this_quarter: { startDate: "date_trunc('quarter', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      previous_quarter: { startDate: "date_trunc('quarter', CURRENT_DATE - INTERVAL '3 months')", endDate: "date_trunc('quarter', CURRENT_DATE) - INTERVAL '1 day'" },
      this_year: { startDate: "date_trunc('year', CURRENT_DATE)", endDate: "CURRENT_DATE" },
      previous_year: { startDate: "date_trunc('year', CURRENT_DATE - INTERVAL '1 year')", endDate: "date_trunc('year', CURRENT_DATE) - INTERVAL '1 day'" },
      "24h": { startDate: "(CURRENT_TIMESTAMP - INTERVAL '24 hours')::date", endDate: "CURRENT_DATE" },
      "7d": { startDate: "CURRENT_DATE - INTERVAL '7 days'", endDate: "CURRENT_DATE" },
      "30d": { startDate: "CURRENT_DATE - INTERVAL '30 days'", endDate: "CURRENT_DATE" },
      "90d": { startDate: "CURRENT_DATE - INTERVAL '90 days'", endDate: "CURRENT_DATE" }
    };
    const selectedDateRangePreset = selectedDateRangePresets[range] || selectedDateRangePresets["30d"];
    const selectedDateRangeExpressions = range === "lifetime"
      ? { startDate: "NULL::date", endDate: "NULL::date" }
      : range === "custom"
        ? {
          startDate: fromDate ? "$1::date" : toDate ? "NULL::date" : "CURRENT_DATE - INTERVAL '30 days'",
          endDate: toDate ? `$${fromDate ? 2 : 1}::date` : fromDate ? "NULL::date" : "CURRENT_DATE"
        }
        : selectedDateRangePreset;
    const hasPreviousDateRange = range !== "lifetime" &&
      (range !== "custom" || Boolean(fromDate && toDate));
    const selectedStartDateExpression = `(${selectedDateRangeExpressions.startDate})::date`;
    const previousPeriodStartDateExpression = hasPreviousDateRange
      ? ({
        this_week: `(date_trunc('week', ${selectedStartDateExpression})::date - 7)`,
        this_month: `((date_trunc('month', ${selectedStartDateExpression}) - INTERVAL '1 month')::date)`,
        previous_month: `((date_trunc('month', ${selectedStartDateExpression}) - INTERVAL '1 month')::date)`,
        this_quarter: `((date_trunc('quarter', ${selectedStartDateExpression}) - INTERVAL '3 months')::date)`,
        previous_quarter: `((date_trunc('quarter', ${selectedStartDateExpression}) - INTERVAL '3 months')::date)`,
        this_year: `((date_trunc('year', ${selectedStartDateExpression}) - INTERVAL '1 year')::date)`,
        previous_year: `((date_trunc('year', ${selectedStartDateExpression}) - INTERVAL '1 year')::date)`
      }[range] || `(${selectedStartDateExpression} - (((${selectedDateRangeExpressions.endDate})::date - ${selectedStartDateExpression}) + 1))`)
      : "NULL::date";
    const previousPeriodEndDateExpression = hasPreviousDateRange
      ? `(${selectedStartDateExpression} - 1)`
      : "NULL::date";
    const previousDownloadFilters = [];
    if (hasPreviousDateRange) {
      previousDownloadFilters.push(`d.downloaded_at >= ${previousPeriodStartDateExpression}`);
      previousDownloadFilters.push(`d.downloaded_at < (${selectedDateRangeExpressions.startDate})::date`);
    }
    if (region && region !== "All" && regionConditions[region]) {
      previousDownloadFilters.push(regionConditions[region]);
    }
    if (segmentValueIndex) previousDownloadFilters.push(`o.order_type = $${segmentValueIndex}`);
    if (gatewayValueIndex) previousDownloadFilters.push(`o.payment_gateway ILIKE $${gatewayValueIndex}`);
    const previousDownloadFilterSql = previousDownloadFilters.length ? `WHERE ${previousDownloadFilters.join(" AND ")}` : "";
    const previousAssetDownloadFilterSql = hasPreviousDateRange
      ? previousDownloadFilterSql
        .replace(/\bd\./g, "previous_asset_download.")
        .replace(/\bo\./g, "previous_asset_order.")
      : "";
    const previousAssetDownloadValueSql = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM downloads previous_asset_download
        LEFT JOIN orders previous_asset_order ON previous_asset_order.id = previous_asset_download.order_id
        ${previousAssetDownloadFilterSql}
          AND previous_asset_download.image_id = i.id)`
      : "NULL::int";
    const getPreviousOrderConditions = (alias, additionalConditions = []) => comparisonFilters
      .map((condition) => condition.replace(/\bo\./g, `${alias}.`))
      .concat([
        `${alias}.created_at >= ${previousPeriodStartDateExpression}`,
        `${alias}.created_at < (${selectedDateRangeExpressions.startDate})::date`,
        ...additionalConditions
      ]);
    const previousAssetOrderFilterSql = hasPreviousDateRange
      ? `WHERE ${getPreviousOrderConditions("o").join(" AND ")}`
      : "WHERE FALSE";
    const previousContributorPerformanceUploadDateClause = hasPreviousDateRange
      ? `i.created_at >= ${previousPeriodStartDateExpression}
        AND i.created_at < (${selectedDateRangeExpressions.startDate})::date`
      : "FALSE";
    const previousContributorPerformanceOrderFilterSql = hasPreviousDateRange
      ? `WHERE ${getPreviousOrderConditions("o").join(" AND ")}`
      : "WHERE FALSE";
    const comparablePreviousDownloadFilterSql = hasPreviousDateRange
      ? previousDownloadFilterSql
      : "WHERE FALSE";
    const previousSubscriptionOrderFilters = hasPreviousDateRange
      ? [
        `previous_subscription.created_at >= ${previousPeriodStartDateExpression}`,
        `previous_subscription.created_at < (${selectedDateRangeExpressions.startDate})::date`,
        ...(segment && segment !== "All" && segment.toLowerCase() !== "subscription" ? ["FALSE"] : []),
        ...(region && region !== "All" && regionConditions[region]
          ? [regionConditions[region].replace(/\bo\./g, "previous_subscription_order.")]
          : []),
        ...(gatewayValueIndex
          ? [`COALESCE(previous_subscription_order.payment_gateway, previous_subscription_payment.gateway) ILIKE $${gatewayValueIndex}`]
          : [])
      ]
      : [];
    const previousPeriodTotalOrdersSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int FROM orders comparison_order WHERE ${
        getPreviousOrderConditions("comparison_order").join(" AND ")
      }) AS "previousTotalOrders"`
      : `NULL::int AS "previousTotalOrders"`;
    const previousNewCustomersSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM users previous_customer
        WHERE previous_customer.role ILIKE 'customer'
          AND previous_customer.created_at >= ${previousPeriodStartDateExpression}
          AND previous_customer.created_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousNewCustomers"`
      : `NULL::int AS "previousNewCustomers"`;
    const previousNewContributorsSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM users previous_contributor
        WHERE previous_contributor.role ILIKE 'contributor'
          AND previous_contributor.created_at >= ${previousPeriodStartDateExpression}
          AND previous_contributor.created_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousNewContributors"`
      : `NULL::int AS "previousNewContributors"`;
    const previousPendingAssetsSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM images previous_pending_asset
        WHERE LOWER(COALESCE(previous_pending_asset.status, '')) = 'pending'
          AND previous_pending_asset.created_at >= ${previousPeriodStartDateExpression}
          AND previous_pending_asset.created_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousPendingAssets"`
      : `NULL::int AS "previousPendingAssets"`;
    const previousFeaturedAssetsSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM images previous_featured_asset
        WHERE previous_featured_asset.is_featured = TRUE
          AND COALESCE(previous_featured_asset.featured_at, previous_featured_asset.updated_at) >= ${previousPeriodStartDateExpression}
          AND COALESCE(previous_featured_asset.featured_at, previous_featured_asset.updated_at) < (${selectedDateRangeExpressions.startDate})::date) AS "previousFeaturedAssets"`
      : `NULL::int AS "previousFeaturedAssets"`;
    const previousTrendingAssetsSelect = hasPreviousDateRange
      ? `(SELECT COUNT(DISTINCT previous_trending_download.image_id)::int
        FROM downloads previous_trending_download
        JOIN images previous_trending_asset ON previous_trending_asset.id = previous_trending_download.image_id
        WHERE LOWER(COALESCE(previous_trending_asset.status, '')) IN ('approved', 'published', 'live')
          AND previous_trending_download.downloaded_at >= ${previousPeriodStartDateExpression}
          AND previous_trending_download.downloaded_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousTrendingAssets"`
      : `NULL::int AS "previousTrendingAssets"`;
    const previousApprovalRateSelect = hasPreviousDateRange
      ? `(SELECT COALESCE(ROUND(
          COUNT(*) FILTER (
            WHERE LOWER(COALESCE(previous_approval_asset.status, '')) IN ('approved', 'published', 'live')
          )::numeric / NULLIF(COUNT(*), 0) * 100,
          2
        ), 0)::numeric
        FROM images previous_approval_asset
        WHERE previous_approval_asset.created_at >= ${previousPeriodStartDateExpression}
          AND previous_approval_asset.created_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousApprovalRate"`
      : `NULL::numeric AS "previousApprovalRate"`;
    const previousRejectionRateSelect = hasPreviousDateRange
      ? `(SELECT COALESCE(ROUND(
          COUNT(*) FILTER (
            WHERE LOWER(COALESCE(previous_rejection_asset.status, '')) = 'rejected'
          )::numeric / NULLIF(COUNT(*), 0) * 100,
          2
        ), 0)::numeric
        FROM images previous_rejection_asset
        WHERE previous_rejection_asset.created_at >= ${previousPeriodStartDateExpression}
          AND previous_rejection_asset.created_at < (${selectedDateRangeExpressions.startDate})::date) AS "previousRejectionRate"`
      : `NULL::numeric AS "previousRejectionRate"`;
    const previousTopUploadContributorSelect = hasPreviousDateRange
      ? `(SELECT COALESCE(MAX(upload_count), 0)::int
        FROM (
          SELECT COUNT(i.id)::int AS upload_count
          FROM users previous_contributor
          JOIN images i ON i.uploaded_by = previous_contributor.id
          WHERE previous_contributor.role ILIKE 'contributor'
            AND i.created_at >= ${previousPeriodStartDateExpression}
            AND i.created_at < (${selectedDateRangeExpressions.startDate})::date
          GROUP BY previous_contributor.id
        ) previous_upload_counts) AS "previousTopUploadContributorUploads"`
      : `NULL::int AS "previousTopUploadContributorUploads"`;
    const previousAverageBasketSizeSelect = hasPreviousDateRange
      ? `(SELECT COALESCE(ROUND(
          SUM(previous_basket_item.quantity)::numeric
            / NULLIF(COUNT(DISTINCT previous_basket_order.id), 0),
          2
        ), 0)::numeric
        FROM orders previous_basket_order
        JOIN order_items previous_basket_item ON previous_basket_item.order_id = previous_basket_order.id
        WHERE ${
          getPreviousOrderConditions("previous_basket_order", [
            "previous_basket_order.order_status IN ('completed', 'paid')"
          ]).join(" AND ")
        }) AS "previousAverageBasketSize"`
      : `NULL::numeric AS "previousAverageBasketSize"`;
    const previousAverageOrderValueByCurrencySelect = hasPreviousDateRange
      ? `(SELECT COALESCE(jsonb_object_agg(
          previous_average.currency_code,
          jsonb_build_object(
            'averageOrderValue', previous_average.average_order_value,
            'completedOrders', previous_average.completed_orders
          )
        ), '{}'::jsonb)
        FROM (
          SELECT
            COALESCE(NULLIF(UPPER(BTRIM(comparison_order.currency)), ''), 'INR') AS currency_code,
            COALESCE(ROUND(AVG(comparison_order.total_amount)::numeric, 2), 0)::numeric AS average_order_value,
            COUNT(*)::int AS completed_orders
          FROM orders comparison_order
          WHERE ${getPreviousOrderConditions("comparison_order", [
            "comparison_order.order_status IN ('completed', 'paid')"
          ]).join(" AND ")}
          GROUP BY COALESCE(NULLIF(UPPER(BTRIM(comparison_order.currency)), ''), 'INR')
        ) previous_average) AS "previousAverageOrderValueByCurrency"`
      : `NULL::jsonb AS "previousAverageOrderValueByCurrency"`;
    const previousRepeatPurchaseRateSelect = hasPreviousDateRange
      ? `COALESCE(ROUND((
          SELECT COUNT(*) FILTER (WHERE customer_orders.order_count > 1)::numeric
            / NULLIF(COUNT(*), 0) * 100
          FROM (
            SELECT previous_repeat_order.customer_id, COUNT(*) AS order_count
            FROM orders previous_repeat_order
            WHERE ${getPreviousOrderConditions("previous_repeat_order", [
              "previous_repeat_order.order_status IN ('completed', 'paid')",
              "previous_repeat_order.customer_id IS NOT NULL"
            ]).join(" AND ")}
            GROUP BY previous_repeat_order.customer_id
          ) customer_orders
        ), 2), 0)::numeric AS "previousRepeatPurchaseRate"`
      : `NULL::numeric AS "previousRepeatPurchaseRate"`;
    const previousHighestValueOrderSelect = hasPreviousDateRange
      ? `(SELECT jsonb_build_object(
          'amount', comparison_order.total_amount,
          'currency', COALESCE(NULLIF(UPPER(BTRIM(comparison_order.currency)), ''), 'INR')
        )
        FROM orders comparison_order
        WHERE ${getPreviousOrderConditions("comparison_order", [
          "comparison_order.order_status IN ('completed', 'paid')"
        ]).join(" AND ")}
        ORDER BY comparison_order.total_amount DESC, comparison_order.created_at DESC, comparison_order.id DESC
        LIMIT 1) AS "previousHighestValueOrder"`
      : `NULL::jsonb AS "previousHighestValueOrder"`;
    const previousLowestValueOrderSelect = hasPreviousDateRange
      ? `(SELECT jsonb_build_object(
          'amount', comparison_order.total_amount,
          'currency', COALESCE(NULLIF(UPPER(BTRIM(comparison_order.currency)), ''), 'INR')
        )
        FROM orders comparison_order
        WHERE ${getPreviousOrderConditions("comparison_order", [
          "comparison_order.order_status IN ('completed', 'paid')",
          "comparison_order.total_amount > 0"
        ]).join(" AND ")}
        ORDER BY comparison_order.total_amount ASC, comparison_order.created_at DESC, comparison_order.id DESC
        LIMIT 1) AS "previousLowestValueOrder"`
      : `NULL::jsonb AS "previousLowestValueOrder"`;
    const previousSubscriptionOrderCountSelect = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM custom_subscriptions previous_subscription
        LEFT JOIN LATERAL (
          SELECT candidate_order.*
          FROM orders candidate_order
          WHERE candidate_order.id::text = previous_subscription.custom_pricing->>'orderId'
            OR candidate_order.subscription_id = previous_subscription.id
          ORDER BY (candidate_order.id::text = previous_subscription.custom_pricing->>'orderId') DESC,
            candidate_order.created_at DESC,
            candidate_order.id DESC
          LIMIT 1
        ) previous_subscription_order ON TRUE
        LEFT JOIN LATERAL (
          SELECT candidate_payment.*
          FROM payments candidate_payment
          WHERE candidate_payment.order_id = previous_subscription_order.id
            OR candidate_payment.order_id::text = previous_subscription.custom_pricing->>'orderId'
          ORDER BY candidate_payment.created_at DESC
          LIMIT 1
        ) previous_subscription_payment ON TRUE
        WHERE ${
          previousSubscriptionOrderFilters.concat([
            "LOWER(BTRIM(COALESCE(previous_subscription.status, ''))) = 'completed'",
            "COALESCE(previous_subscription_order.id::text, NULLIF(BTRIM(previous_subscription.custom_pricing->>'orderId'), '')) ~ '^[0-9]+$'"
          ]).join(" AND ")
        }) AS "previousSubscriptionOrderCount"`
      : `NULL::int AS "previousSubscriptionOrderCount"`;
    const orderMetricSelects = orderMetricPeriods.flatMap(({ key, orderCondition, downloadCondition, startDate, endDate }) => [
      `COUNT(*) FILTER (WHERE ${orderCondition})::int AS "${key}TotalOrders"`,
      `COUNT(*) FILTER (WHERE ${orderCondition} AND LOWER(COALESCE(o.order_status, '')) IN ('completed', 'paid'))::int AS "${key}CompletedOrders"`,
      `COUNT(*) FILTER (WHERE ${orderCondition} AND LOWER(COALESCE(o.order_status, '')) = 'pending')::int AS "${key}PendingOrders"`,
      `COUNT(*) FILTER (WHERE ${orderCondition} AND LOWER(COALESCE(o.order_status, '')) IN ('cancelled', 'canceled'))::int AS "${key}CancelledOrders"`,
      `COUNT(*) FILTER (WHERE ${orderCondition} AND LOWER(COALESCE(o.refund_status, '')) = 'refunded')::int AS "${key}RefundedOrders"`,
      `(SELECT COUNT(*)::int FROM downloads d LEFT JOIN orders o ON o.id = d.order_id ${downloadFilterSql} ${downloadFilterSql ? "AND" : "WHERE"} ${downloadCondition}) AS "${key}Downloads"`,
      `to_char((${startDate})::date, 'YYYY-MM-DD') AS "${key}StartDate"`,
      `to_char((${endDate})::date, 'YYYY-MM-DD') AS "${key}EndDate"`
    ]).concat([
      `to_char((${selectedDateRangeExpressions.startDate})::date, 'YYYY-MM-DD') AS "selectedStartDate"`,
      `to_char((${selectedDateRangeExpressions.endDate})::date, 'YYYY-MM-DD') AS "selectedEndDate"`,
      `to_char((${previousPeriodStartDateExpression})::date, 'YYYY-MM-DD') AS "previousStartDate"`,
      `to_char((${previousPeriodEndDateExpression})::date, 'YYYY-MM-DD') AS "previousEndDate"`,
      previousPeriodTotalOrdersSelect,
      previousNewCustomersSelect,
      previousNewContributorsSelect,
      previousTopUploadContributorSelect,
      previousPendingAssetsSelect,
      previousFeaturedAssetsSelect,
      previousTrendingAssetsSelect,
      previousApprovalRateSelect,
      previousRejectionRateSelect,
      previousAverageBasketSizeSelect,
      previousAverageOrderValueByCurrencySelect,
      previousRepeatPurchaseRateSelect,
      previousSubscriptionOrderCountSelect,
      previousHighestValueOrderSelect,
      previousLowestValueOrderSelect
    ]);
    // Allocate each completed order's total across its items so item-based breakdowns reconcile.
    const allocatedOrderItemRevenueCte = buildAllocatedOrderItemRevenueCte(filterSql);
    const contributorOrderTotalsCte = buildContributorOrderTotalsCte(
      buildContributorDisplayNameSql("oi")
    );
    const assetViewsDateValues = [];
    const assetViewsDateConditions = [];
    if (range === "custom") {
      if (fromDate) {
        assetViewsDateValues.push(fromDate);
        assetViewsDateConditions.push(`view_event.created_at >= $${assetViewsDateValues.length}::date`);
      }
      if (toDate) {
        assetViewsDateValues.push(toDate);
        assetViewsDateConditions.push(`view_event.created_at < ($${assetViewsDateValues.length}::date + INTERVAL '1 day')`);
      }
    } else {
      const assetViewsDateClause = getAnalyticsDateClause("view_event.created_at", range);
      if (assetViewsDateClause) assetViewsDateConditions.push(assetViewsDateClause);
    }
    const assetViewsDateClause = assetViewsDateConditions.length
      ? assetViewsDateConditions.join(" AND ")
      : "TRUE";
    const assetLikesDateValues = [];
    const assetLikesDateConditions = [];
    if (range === "custom") {
      if (fromDate) {
        assetLikesDateValues.push(fromDate);
        assetLikesDateConditions.push(`like_event.created_at >= $${assetLikesDateValues.length}::date`);
      }
      if (toDate) {
        assetLikesDateValues.push(toDate);
        assetLikesDateConditions.push(`like_event.created_at < ($${assetLikesDateValues.length}::date + INTERVAL '1 day')`);
      }
    } else {
      const assetLikesDateClause = getAnalyticsDateClause("like_event.created_at", range);
      if (assetLikesDateClause) assetLikesDateConditions.push(assetLikesDateClause);
    }
    const assetLikesDateClause = assetLikesDateConditions.length
      ? assetLikesDateConditions.join(" AND ")
      : "TRUE";
    const assetFavoritesDateValues = [];
    const assetFavoritesDateConditions = [];
    if (range === "custom") {
      if (fromDate) {
        assetFavoritesDateValues.push(fromDate);
        assetFavoritesDateConditions.push(`favorite_event.created_at >= $${assetFavoritesDateValues.length}::date`);
      }
      if (toDate) {
        assetFavoritesDateValues.push(toDate);
        assetFavoritesDateConditions.push(`favorite_event.created_at < ($${assetFavoritesDateValues.length}::date + INTERVAL '1 day')`);
      }
    } else {
      const assetFavoritesDateClause = getAnalyticsDateClause("favorite_event.created_at", range);
      if (assetFavoritesDateClause) assetFavoritesDateConditions.push(assetFavoritesDateClause);
    }
    const assetFavoritesDateClause = assetFavoritesDateConditions.length
      ? assetFavoritesDateConditions.join(" AND ")
      : "TRUE";
    const assetSharesDateValues = [];
    const assetSharesDateConditions = [];
    if (range === "custom") {
      if (fromDate) {
        assetSharesDateValues.push(fromDate);
        assetSharesDateConditions.push(`share_event.created_at >= $${assetSharesDateValues.length}::date`);
      }
      if (toDate) {
        assetSharesDateValues.push(toDate);
        assetSharesDateConditions.push(`share_event.created_at < ($${assetSharesDateValues.length}::date + INTERVAL '1 day')`);
      }
    } else {
      const assetSharesDateClause = getAnalyticsDateClause("share_event.created_at", range);
      if (assetSharesDateClause) assetSharesDateConditions.push(assetSharesDateClause);
    }
    const assetSharesDateClause = assetSharesDateConditions.length
      ? assetSharesDateConditions.join(" AND ")
      : "TRUE";
    const previousAssetViewsSql = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM activity_events previous_view_event
        WHERE previous_view_event.event_type = 'ASSET_VIEWED'
          AND previous_view_event.asset_id = i.id
          AND previous_view_event.created_at >= ${previousPeriodStartDateExpression}
          AND previous_view_event.created_at < (${selectedDateRangeExpressions.startDate})::date)`
      : "NULL::int";
    const previousAssetLikesSql = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM activity_events previous_like_event
        WHERE previous_like_event.event_type = 'ASSET_LIKED'
          AND previous_like_event.asset_id = i.id
          AND previous_like_event.created_at >= ${previousPeriodStartDateExpression}
          AND previous_like_event.created_at < (${selectedDateRangeExpressions.startDate})::date)`
      : "NULL::int";
    const previousAssetFavoritesSql = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM activity_events previous_favorite_event
        WHERE previous_favorite_event.event_type = 'ASSET_FAVORITED'
          AND previous_favorite_event.asset_id = i.id
          AND previous_favorite_event.created_at >= ${previousPeriodStartDateExpression}
          AND previous_favorite_event.created_at < (${selectedDateRangeExpressions.startDate})::date)`
      : "NULL::int";
    const previousAssetSharesSql = hasPreviousDateRange
      ? `(SELECT COUNT(*)::int
        FROM activity_events previous_share_event
        WHERE previous_share_event.event_type = 'ASSET_SHARED'
          AND previous_share_event.asset_id = i.id
          AND previous_share_event.created_at >= ${previousPeriodStartDateExpression}
          AND previous_share_event.created_at < (${selectedDateRangeExpressions.startDate})::date)`
      : "NULL::int";

    const [summaryResult, periodOrderMetricsResult, revenueSeriesResult, salesSeriesResult, categoryBreakdownResult, categoryOrderBreakdownResult, categoryCurrencyBreakdownResult, downloadLicenseBreakdownResult, downloadTypeBreakdownResult, contributorBreakdownResult, uploadContributorBreakdownResult, uploadHourBreakdownResult, previousUploadHourBreakdownResult, contributorPerformanceBreakdownResult, previousContributorPerformanceBreakdownResult, approvedAssetContributorBreakdownResult, assetBreakdownResult, approvedSoldAssetBreakdownResult, customerBreakdownResult, customerCurrencyBreakdownResult, geographyBreakdownResult, geographyDetailsResult, contributorUploadGeographyResult, alertsResult, downloadBreakdownResult, currencyBreakdownResult, licenseBreakdownResult, gatewayBreakdownResult, couponBreakdownResult, contributorCurrencyBreakdownResult, contributorPerformanceCurrencyBreakdownResult, assetCurrencyBreakdownResult, currencyCollectionBreakdownResult, collectionOrderBreakdownResult, geographyCurrencyBreakdownResult, geographyStateCurrencyBreakdownResult, licenseCurrencyBreakdownResult, licenseCollectionBreakdownResult, gatewayCurrencyBreakdownResult, couponCurrencyBreakdownResult, downloadSeriesResult, downloadCategoryBreakdownResult, downloadContributorBreakdownResult, previousDownloadContributorBreakdownResult, assetOrderDownloadBreakdownResult, previousAssetOrderDownloadBreakdownResult, downloadCustomerBreakdownResult, downloadGeographyBreakdownResult, assetViewsResult, assetLikesResult, assetLikesLowestResult,     assetFavoritesResult, assetSharesResult, pricingSettingsResult, customerLifetimeMetricsResult, subscriptionMetricsResult, subscriptionRunRateByCurrencyResult, subscriptionPlanBreakdownResult, subscriptionGeographyDetailsResult, subscriptionGeographyOrdersResult, subscriptionPlanCollectionDownloadsResult, highestValueOrdersResult, subscriptionOrdersResult, repeatPurchaseBreakdownResult, customerSegmentationResult, contributorCommissionResult] = await Promise.all([
      pool.query(`${subscriptionUsageCte}
        SELECT
          COALESCE(SUM(CASE WHEN order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "totalRevenue",
          (
            COALESCE(SUM(CASE WHEN order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)
            - COALESCE((
              SELECT SUM(r.amount)
              FROM refunds r
              JOIN orders refunded_order ON refunded_order.id = r.order_id
              ${filterSql ? filterSql.replace(/\bo\./g, "refunded_order.") : ""}
              ${filterSql ? "AND" : "WHERE"} LOWER(COALESCE(r.status, '')) = 'approved'
            ), 0)
          )::numeric AS "netRevenue",
          COALESCE(SUM(CASE WHEN created_at::date = CURRENT_DATE AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "todaysRevenue",
          COALESCE(SUM(CASE WHEN created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours' AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "revenueLast24Hours",
          COALESCE(SUM(CASE WHEN created_at >= date_trunc('hour', CURRENT_TIMESTAMP) AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "revenueThisHour",
          COALESCE(SUM(CASE WHEN created_at >= CURRENT_TIMESTAMP - INTERVAL '60 minutes' AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "revenueLast60Minutes",
          COALESCE(SUM(CASE WHEN created_at::date >= date_trunc('week', CURRENT_DATE)::date AND created_at::date <= CURRENT_DATE AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "weeklyRevenue",
          COALESCE(SUM(CASE WHEN created_at::date >= (date_trunc('week', CURRENT_DATE)::date - 7) AND created_at::date < date_trunc('week', CURRENT_DATE)::date AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "lastWeekRevenue",
          COALESCE(SUM(CASE WHEN created_at::date >= date_trunc('month', CURRENT_DATE)::date AND created_at::date <= CURRENT_DATE AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "monthlyRevenue",
          COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND created_at < date_trunc('month', CURRENT_DATE) AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "lastMonthRevenue",
          COALESCE(SUM(CASE WHEN created_at::date >= ${currentFinancialQuarterStart}::date AND created_at::date <= CURRENT_DATE AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "currentQuarterRevenue",
          COALESCE(SUM(CASE WHEN created_at >= (${currentFinancialQuarterStart} - INTERVAL '3 months') AND created_at < ${currentFinancialQuarterStart} AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "lastQuarterRevenue",
          COALESCE(SUM(CASE WHEN created_at::date >= ${currentFinancialYearStart} AND created_at::date <= CURRENT_DATE AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "yearlyRevenue",
          COALESCE(SUM(CASE WHEN created_at >= ${previousFinancialYearStart} AND created_at < ${currentFinancialYearStart} AND order_status IN ('completed', 'paid') THEN total_amount ELSE 0 END), 0)::numeric AS "lastYearRevenue",
          COUNT(*)::int AS "totalOrders",
          SUM(CASE WHEN order_status IN ('completed', 'paid') THEN 1 ELSE 0 END)::int AS "completedOrders",
          COUNT(DISTINCT customer_id) FILTER (
            WHERE order_status IN ('completed', 'paid') AND customer_id IS NOT NULL
          )::int AS "uniquePurchasingCustomers",
          COALESCE(ROUND((
            SUM(CASE WHEN order_status IN ('completed', 'paid') THEN 1 ELSE 0 END)::numeric
            / NULLIF(COUNT(DISTINCT customer_id) FILTER (
              WHERE order_status IN ('completed', 'paid') AND customer_id IS NOT NULL
            ), 0)
          ), 2), 0)::numeric AS "purchaseFrequency",
          SUM(CASE WHEN LOWER(order_status) = 'pending' THEN 1 ELSE 0 END)::int AS "pendingOrders",
          SUM(CASE WHEN LOWER(order_status) IN ('cancelled', 'canceled') THEN 1 ELSE 0 END)::int AS "cancelledOrders",
          SUM(CASE WHEN LOWER(refund_status) = 'refunded' THEN 1 ELSE 0 END)::int AS "refundedOrders",
          COALESCE((
            SELECT SUM(GREATEST(COALESCE(cart_item.quantity, 1), 0))
            FROM user_cart_items cart_item
            JOIN users cart_customer ON cart_customer.id = cart_item.user_id
            WHERE LOWER(COALESCE(cart_item.item_type, 'asset')) = 'asset'
              AND LOWER(BTRIM(COALESCE(cart_customer.role, ''))) = 'customer'
          ), 0)::int AS "assetsInCarts",
          COALESCE((
            SELECT COUNT(DISTINCT cart_item.user_id)
            FROM user_cart_items cart_item
            JOIN users cart_customer ON cart_customer.id = cart_item.user_id
            WHERE LOWER(COALESCE(cart_item.item_type, 'asset')) = 'asset'
              AND GREATEST(COALESCE(cart_item.quantity, 1), 0) > 0
              AND LOWER(BTRIM(COALESCE(cart_customer.role, ''))) = 'customer'
          ), 0)::int AS "customersWithAssetsInCart",
          COALESCE(ROUND((AVG(total_amount) FILTER (WHERE order_status IN ('completed', 'paid')))::numeric, 2), 0)::numeric AS "averageOrderValue",
          COALESCE(MAX(total_amount) FILTER (WHERE order_status IN ('completed', 'paid')), 0)::numeric AS "largestOrderValue",
          COALESCE(ROUND((
            SELECT SUM(oi.quantity)::numeric / NULLIF(COUNT(DISTINCT basket_order.id), 0)
            FROM orders basket_order
            JOIN order_items oi ON oi.order_id = basket_order.id
            ${filterSql ? filterSql.replace(/\bo\./g, "basket_order.") : ""}
            ${filterSql ? "AND" : "WHERE"} basket_order.order_status IN ('completed', 'paid')
          ), 2), 0)::numeric AS "averageBasketSize",
          COALESCE(ROUND((
            SELECT COUNT(*) FILTER (WHERE customer_orders.order_count > 1)::numeric
              / NULLIF(COUNT(*), 0) * 100
            FROM (
              SELECT repeat_order.customer_id, COUNT(*) AS order_count
              FROM orders repeat_order
              ${filterSql ? filterSql.replace(/\bo\./g, "repeat_order.") : ""}
              ${filterSql ? "AND" : "WHERE"} repeat_order.order_status IN ('completed', 'paid')
                AND repeat_order.customer_id IS NOT NULL
              GROUP BY repeat_order.customer_id
            ) customer_orders
          ), 2), 0)::numeric AS "repeatPurchaseRate",
          COALESCE(ROUND((
            COUNT(CASE WHEN order_status IN ('completed', 'paid') THEN 1 END)::numeric
            / NULLIF((SELECT COUNT(*) FROM visitor_logs v WHERE ${visitorDateClause}), 0)
          ) * 100, 2), 0)::numeric AS "conversionRate",
          COALESCE(ROUND((
            SELECT SUM(lifetime_order.total_amount) / NULLIF(COUNT(DISTINCT lifetime_order.customer_id), 0)
            FROM orders lifetime_order
            WHERE lifetime_order.order_status IN ('completed', 'paid')
          )::numeric, 2), 0)::numeric AS "customerLifetimeValue",
          COALESCE((
            SELECT SUM(subscription_usage.amount * COALESCE(subscription_usage.exchange_rate, 1)
              / subscription_usage.duration_months)
            FROM subscription_usage
            WHERE ${subscriptionRunRateEligibleClause}
              AND subscription_usage.duration_months > 0
          ), 0)::numeric AS "monthlyRecurringRevenue",
          COALESCE((
            SELECT SUM(subscription_usage.amount * COALESCE(subscription_usage.exchange_rate, 1)
              / subscription_usage.duration_months * 12)
            FROM subscription_usage
            WHERE ${subscriptionRunRateEligibleClause}
              AND subscription_usage.duration_months > 0
          ), 0)::numeric AS "annualRecurringRevenue",
          (
            SELECT COUNT(*)::int
            FROM subscription_usage
            WHERE subscription_usage.status = 'active'
              AND (subscription_usage.custom_start_date IS NULL OR subscription_usage.custom_start_date <= CURRENT_DATE)
              AND (subscription_usage.custom_end_date IS NULL OR subscription_usage.custom_end_date >= CURRENT_DATE)
              AND (
                subscription_usage.download_limit IS NULL
                OR subscription_usage.download_limit < 0
                OR subscription_usage.used_downloads < subscription_usage.download_limit
              )
          ) AS "activeSubscriptions",
          (
            SELECT COUNT(*)::int
            FROM subscription_usage
            WHERE subscription_usage.status = 'completed'
              AND ${subscriptionUsageCreatedDateClause}
          ) AS "completedSubscriptions",
          (
            SELECT COUNT(*)::int
            FROM subscription_usage
            WHERE subscription_usage.status IN ('active', 'completed', 'expired')
              AND subscription_usage.custom_end_date IS NOT NULL
              AND subscription_usage.custom_end_date < CURRENT_DATE
              AND NOT (
                subscription_usage.download_limit > 0
                AND subscription_usage.used_downloads >= subscription_usage.download_limit
              )
          ) AS "expiredSubscriptions",
          (SELECT COUNT(*)::int FROM activity_events WHERE event_type = 'SUBSCRIPTION_CANCELLED') AS "subscriptionCancellations",
          (SELECT COUNT(*)::int FROM users WHERE role ILIKE 'customer' AND status ILIKE 'active') AS "activeCustomers",
          (SELECT COUNT(*)::int FROM users WHERE role ILIKE 'customer'
            AND (last_login_at IS NULL OR last_login_at < CURRENT_TIMESTAMP - INTERVAL '90 days')) AS "inactiveCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'customer') AS "totalCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'customer' AND ${oldCustomerDateClause}) AS "oldCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'customer'
            AND (${range === "lifetime" ? "TRUE" : `(${oldCustomerDateClause})`})
            AND (u.last_login_at IS NULL OR u.last_login_at < CURRENT_TIMESTAMP - INTERVAL '90 days')) AS "lostCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'customer'
            AND ${range === "lifetime" ? "TRUE" : `(${oldCustomerDateClause})`}) AS "startingCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'customer' AND ${customerDateClause}) AS "newCustomers",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'contributor' AND ${customerDateClause}) AS "newContributors",
          (SELECT COUNT(DISTINCT u.id)::int FROM users u JOIN images i ON i.uploaded_by = u.id WHERE u.role ILIKE 'contributor' AND u.status ILIKE 'active') AS "activeContributors",
          (SELECT COUNT(*)::int FROM users u WHERE u.role ILIKE 'contributor' AND ${INACTIVE_CONTRIBUTOR_LOGIN_FILTER}) AS "inactiveContributors",
          (SELECT COUNT(*)::int FROM images i WHERE i.status ILIKE 'pending' AND ${pendingAssetsDateClause}) AS "pendingAssets",
          (SELECT COUNT(*)::int
            FROM images i
            WHERE ${pendingAssetsDateClause}) AS "approvalRateTotalUploads",
          (SELECT COUNT(*) FILTER (
              WHERE LOWER(COALESCE(i.status, '')) IN ('approved', 'published', 'live')
            )::int
            FROM images i
            WHERE ${pendingAssetsDateClause}) AS "approvalRateApprovedUploads",
          (SELECT COUNT(*) FILTER (
              WHERE LOWER(COALESCE(i.status, '')) = 'rejected'
            )::int
            FROM images i
            WHERE ${pendingAssetsDateClause}) AS "rejectionRateRejectedUploads",
          (SELECT COUNT(*)::int
            FROM images i
            WHERE i.is_featured = TRUE
              AND ${featuredAssetsDateClause}) AS "featuredAssets",
          (SELECT COUNT(DISTINCT trending_download.image_id)::int
            FROM downloads trending_download
            JOIN images trending_asset ON trending_asset.id = trending_download.image_id
            WHERE LOWER(COALESCE(trending_asset.status, '')) IN ('approved', 'published', 'live')
              AND ${trendingAssetsDateClause}) AS "trendingAssets",
          (SELECT COUNT(*)::int FROM images WHERE status ILIKE ANY(ARRAY['approved', 'published', 'live'])) AS "publishedAssets",
          (SELECT COUNT(*)::int FROM images WHERE status ILIKE 'rejected') AS "rejectedAssets",
          (SELECT COUNT(*)::int FROM images) AS "totalAssets",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= CURRENT_DATE::timestamptz
              AND downloaded_at < CURRENT_TIMESTAMP), 0)::int AS "downloadsToday",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= CURRENT_DATE::timestamptz - INTERVAL '1 day'
              AND downloaded_at < CURRENT_DATE::timestamptz), 0)::int AS "downloadsPreviousDay",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= GREATEST(CURRENT_DATE::timestamptz, CURRENT_TIMESTAMP - INTERVAL '1 hour')
              AND downloaded_at < CURRENT_TIMESTAMP), 0)::int AS "downloadsThisHour",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= CURRENT_TIMESTAMP - INTERVAL '2 hour'
              AND downloaded_at < CURRENT_TIMESTAMP - INTERVAL '1 hour'), 0)::int AS "downloadsPreviousHour",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
              AND downloaded_at < CURRENT_TIMESTAMP), 0)::int AS "downloadsThisWeek",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= CURRENT_TIMESTAMP - INTERVAL '14 days'
              AND downloaded_at < CURRENT_TIMESTAMP - INTERVAL '7 days'), 0)::int AS "downloadsPreviousWeek",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= date_trunc('month', CURRENT_DATE)
              AND downloaded_at < CURRENT_TIMESTAMP), 0)::int AS "downloadsThisMonth",
          COALESCE((SELECT COUNT(*) FROM actual_download_events
            WHERE downloaded_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'
              AND downloaded_at < date_trunc('month', CURRENT_DATE)), 0)::int AS "downloadsPreviousMonth",
          COALESCE((
            SELECT COUNT(DISTINCT mc.id)::int
            FROM message_conversations mc
            WHERE mc.status ILIKE 'open'
              AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = mc.id AND m.message_type = 'SUPPORT_MESSAGE')
          ), 0)::int AS "supportTickets",
          COALESCE((
            SELECT COUNT(DISTINCT mc.id)::int
            FROM message_conversations mc
            WHERE mc.status ILIKE 'open'
              AND mc.updated_at >= CURRENT_TIMESTAMP - INTERVAL '15 minutes'
              AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = mc.id)
          ), 0)::int AS "liveChats",
          COALESCE((
            SELECT COUNT(DISTINCT mc.id)::int
            FROM message_conversations mc
            WHERE mc.status ILIKE 'closed'
          ), 0)::int AS "closedChats",
          COALESCE((SELECT COUNT(*)::int FROM newsletter_subscribers WHERE subscribed IS TRUE), 0)::int AS "newsletterSubscribers",
          COALESCE((
            SELECT ROUND(
              COUNT(*) FILTER (WHERE nt.opened_at IS NOT NULL)::numeric
              / NULLIF(COUNT(*) FILTER (WHERE nt.status IN ('delivered', 'opened', 'clicked') OR nt.opened_at IS NOT NULL OR nt.clicked_at IS NOT NULL), 0) * 100,
              2
            )
            FROM newsletter_tracking nt
          ), 0)::numeric AS "newsletterOpenRate",
          COALESCE((
            SELECT ROUND(
              COUNT(*) FILTER (WHERE nt.clicked_at IS NOT NULL)::numeric
              / NULLIF(COUNT(*) FILTER (WHERE nt.status IN ('delivered', 'opened', 'clicked') OR nt.opened_at IS NOT NULL OR nt.clicked_at IS NOT NULL), 0) * 100,
              2
            )
            FROM newsletter_tracking nt
          ), 0)::numeric AS "newsletterClickRate"
        FROM orders o
        ${filterSql}
      `, values),
      pool.query(`
        SELECT ${orderMetricSelects.join(",\n          ")}
        FROM orders o
        ${filterSql}
      `, values),
      pool.query(`
        SELECT DATE(o.created_at) AS label,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS value
        FROM orders o
        ${filterSql}
        GROUP BY DATE(o.created_at)
        ORDER BY DATE(o.created_at)
      `, values),
      pool.query(`
        SELECT DATE(o.created_at) AS label, COUNT(*)::int AS value
        FROM orders o
        ${filterSql}
        GROUP BY DATE(o.created_at)
        ORDER BY DATE(o.created_at)
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(ai.category, 'Uncategorized') AS name,
          COALESCE(SUM(ai.revenue), 0)::numeric AS value
        FROM allocated_order_items ai
        GROUP BY ai.category
        HAVING SUM(ai.revenue) > 0
        ORDER BY value DESC
        LIMIT 8
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        , category_order_items AS (
          SELECT
            ai.order_id,
            COALESCE(
              NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(ai.category), ''), 'Uncategorized'), ',', 1)), ''),
              'Uncategorized'
            ) AS name
          FROM allocated_order_items ai
        )
        SELECT name, COUNT(DISTINCT order_id)::int AS value
        FROM category_order_items
        GROUP BY name
        ORDER BY value DESC, name ASC
        LIMIT 8
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        , category_items AS (
          SELECT
            ai.order_id,
            COALESCE(NULLIF(BTRIM(ai.category), ''), 'Uncategorized') AS category,
            COALESCE(
              NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(ai.category), ''), 'Uncategorized'), ',', 1)), ''),
              'Uncategorized'
            ) AS primary_category,
            COALESCE(
              NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(ai.category), ''), 'Uncategorized'), ',', 2)), ''),
              'Uncategorized'
            ) AS secondary_category,
            ai.currency,
            ai.revenue
          FROM allocated_order_items ai
        ),
        category_primary_order_counts AS (
          SELECT primary_category, currency, COUNT(DISTINCT order_id)::int AS orders
          FROM category_items
          GROUP BY primary_category, currency
        ),
        category_secondary_order_counts AS (
          SELECT secondary_category, currency, COUNT(DISTINCT order_id)::int AS orders
          FROM category_items
          GROUP BY secondary_category, currency
        )
        SELECT
          ci.category,
          ci.currency,
          SUM(ci.revenue)::numeric AS revenue,
          MAX(primary_orders.orders)::int AS "primaryOrders",
          MAX(secondary_orders.orders)::int AS "secondaryOrders"
        FROM category_items ci
        LEFT JOIN category_primary_order_counts primary_orders
          ON primary_orders.primary_category = ci.primary_category
          AND primary_orders.currency = ci.currency
        LEFT JOIN category_secondary_order_counts secondary_orders
          ON secondary_orders.secondary_category = ci.secondary_category
          AND secondary_orders.currency = ci.currency
        GROUP BY ci.category, ci.currency
        HAVING SUM(ci.revenue) > 0
        ORDER BY category ASC, currency ASC
      `, values),
      pool.query(`
        WITH current_license_downloads AS (
          SELECT license_type.name, COUNT(*)::int AS value
          FROM actual_download_events d
          LEFT JOIN orders o ON o.id = d.order_id
          LEFT JOIN users customer ON customer.id = d.user_id
          LEFT JOIN LATERAL (
            SELECT COALESCE(
              (
                SELECT NULLIF(BTRIM(order_item.license), '')
                FROM order_items order_item
                WHERE order_item.order_id = d.order_id
                  AND order_item.asset_id = d.image_id
                ORDER BY order_item.id DESC
                LIMIT 1
              ),
              (
                SELECT NULLIF(BTRIM(customer_download.license), '')
                FROM customer_downloads customer_download
                WHERE customer_download.order_id = d.order_id
                  AND customer_download.user_id = d.user_id
                  AND customer_download.image_id = d.image_id
                ORDER BY customer_download.created_at DESC, customer_download.id DESC
                LIMIT 1
              ),
              'Unknown'
            ) AS name
          ) license_type ON TRUE
          ${downloadFilterSql}
          GROUP BY license_type.name
        ),
        previous_license_downloads AS (
          SELECT license_type.name, COUNT(*)::int AS value
          FROM actual_download_events d
          LEFT JOIN orders o ON o.id = d.order_id
          LEFT JOIN users customer ON customer.id = d.user_id
          LEFT JOIN LATERAL (
            SELECT COALESCE(
              (
                SELECT NULLIF(BTRIM(order_item.license), '')
                FROM order_items order_item
                WHERE order_item.order_id = d.order_id
                  AND order_item.asset_id = d.image_id
                ORDER BY order_item.id DESC
                LIMIT 1
              ),
              (
                SELECT NULLIF(BTRIM(customer_download.license), '')
                FROM customer_downloads customer_download
                WHERE customer_download.order_id = d.order_id
                  AND customer_download.user_id = d.user_id
                  AND customer_download.image_id = d.image_id
                ORDER BY customer_download.created_at DESC, customer_download.id DESC
                LIMIT 1
              ),
              'Unknown'
            ) AS name
          ) license_type ON TRUE
          ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
          GROUP BY license_type.name
        )
        SELECT COALESCE(current_license.name, previous_license.name) AS name,
          COALESCE(current_license.value, 0)::int AS value,
          previous_license.value AS "previousValue"
        FROM current_license_downloads current_license
        FULL OUTER JOIN previous_license_downloads previous_license USING (name)
        ORDER BY COALESCE(current_license.value, 0) DESC, name ASC
      `, values),
      pool.query(`
        WITH download_type_names(name) AS (
          VALUES ('Commercial'::text), ('Editorial'::text)
        ),
        current_type_downloads AS (
          SELECT CASE LOWER(BTRIM(COALESCE(i.type, '')))
              WHEN 'commercial' THEN 'Commercial'
              WHEN 'editorial' THEN 'Editorial'
            END AS name,
            COUNT(*)::int AS value
          FROM actual_download_events d
          JOIN images i ON i.id = d.image_id
          LEFT JOIN orders o ON o.id = d.order_id
          LEFT JOIN users customer ON customer.id = d.user_id
          ${downloadFilterSql}
            AND LOWER(BTRIM(COALESCE(i.type, ''))) IN ('commercial', 'editorial')
          GROUP BY 1
        ),
        previous_type_downloads AS (
          SELECT CASE LOWER(BTRIM(COALESCE(i.type, '')))
              WHEN 'commercial' THEN 'Commercial'
              WHEN 'editorial' THEN 'Editorial'
            END AS name,
            COUNT(*)::int AS value
          FROM actual_download_events d
          JOIN images i ON i.id = d.image_id
          LEFT JOIN orders o ON o.id = d.order_id
          LEFT JOIN users customer ON customer.id = d.user_id
          ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
            AND LOWER(BTRIM(COALESCE(i.type, ''))) IN ('commercial', 'editorial')
          GROUP BY 1
        )
        SELECT download_type.name,
          COALESCE(current_type.value, 0)::int AS value,
          previous_type.value AS "previousValue"
        FROM download_type_names download_type
        LEFT JOIN current_type_downloads current_type USING (name)
        LEFT JOIN previous_type_downloads previous_type USING (name)
        ORDER BY COALESCE(current_type.value, 0) DESC, download_type.name ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown') AS name,
          COALESCE(SUM(ai.revenue), 0)::numeric AS value
        FROM allocated_order_items ai
        GROUP BY COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown')
        HAVING SUM(ai.revenue) > 0
        ORDER BY value DESC
        LIMIT 8
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS name,
          COUNT(i.id)::int AS value
        FROM images i
        JOIN users u ON u.id = i.uploaded_by
        WHERE u.role ILIKE 'contributor'
          ${range === "custom"
            ? `${fromDate ? "AND i.created_at >= $1::date" : ""}
               ${toDate ? `AND i.created_at < ($${fromDate ? 2 : 1}::date + INTERVAL '1 day')` : ""}
               ${!fromDate && !toDate ? "AND i.created_at >= CURRENT_DATE - INTERVAL '30 days'" : ""}`
            : range === "lifetime"
              ? ""
              : `AND ${getAnalyticsDateClause("i.created_at", range)}`
          }
        GROUP BY u.id, COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown')
        HAVING COUNT(i.id) > 0
        ORDER BY value DESC, name ASC
        LIMIT 8
      `, range === "custom" ? values.slice(0, fromDate && toDate ? 2 : 1) : []),
      pool.query(
        buildUploadHourBreakdownSql(pendingAssetsDateClause),
        range === "custom"
          ? values.slice(0, fromDate && toDate ? 2 : fromDate || toDate ? 1 : 0)
          : []
      ),
      pool.query(
        buildUploadHourBreakdownSql(previousContributorPerformanceUploadDateClause),
        range === "custom"
          ? values.slice(0, fromDate && toDate ? 2 : fromDate || toDate ? 1 : 0)
          : []
      ),
      pool.query(buildContributorPerformanceBreakdownSql({
        uploadDateClause: pendingAssetsDateClause,
        orderFilterSql: filterSql
      }), values),
      pool.query(buildContributorPerformanceBreakdownSql({
        uploadDateClause: previousContributorPerformanceUploadDateClause,
        orderFilterSql: previousContributorPerformanceOrderFilterSql
      }), values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS name,
          COUNT(*)::int AS value
        FROM users u
        JOIN images i ON i.uploaded_by = u.id
        WHERE u.role ILIKE 'contributor'
          AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        GROUP BY u.id, COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown')
        ORDER BY value DESC, name ASC
        LIMIT 8
      `),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        , asset_downloads AS (
          SELECT d.image_id, COUNT(*)::int AS downloads
          FROM downloads d
          LEFT JOIN orders o ON o.id = d.order_id
          ${downloadFilterSql}
          GROUP BY d.image_id
        ),
        asset_currency_totals AS (
          SELECT ai.asset_id, ai.currency, SUM(ai.revenue)::numeric AS revenue,
            MAX(NULLIF(BTRIM(ai.title), '')) AS order_item_title,
            MAX(NULLIF(BTRIM(ai.contributor_username), '')) AS contributor_username
          FROM allocated_order_items ai
          GROUP BY ai.asset_id, ai.currency
        ),
        asset_revenue AS (
          SELECT asset_id,
            SUM(revenue)::numeric AS value,
            MAX(order_item_title) AS order_item_title,
            MAX(contributor_username) AS contributor_username,
            jsonb_agg(
              jsonb_build_object('currency', currency, 'revenue', revenue)
              ORDER BY currency
            ) AS currency_values
          FROM asset_currency_totals
          GROUP BY asset_id
        )
        SELECT COALESCE(NULLIF(BTRIM(i.title), ''), asset_revenue.order_item_title, 'Untitled') AS name,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          COALESCE(NULLIF(BTRIM(u.username), ''), asset_revenue.contributor_username, 'Unknown') AS contributor,
          i.created_at AS uploaded_date,
          COALESCE(asset_revenue.value, 0)::numeric AS value,
          asset_downloads.downloads,
          COALESCE(asset_revenue.currency_values, '[]'::jsonb) AS currency_values
        FROM asset_downloads
        JOIN images i ON i.id = asset_downloads.image_id
        LEFT JOIN users u ON u.id = i.uploaded_by
        LEFT JOIN asset_revenue ON asset_revenue.asset_id = asset_downloads.image_id
        ORDER BY asset_downloads.downloads DESC, i.id ASC
        LIMIT 100
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        , sold_asset_totals AS (
          SELECT ai.asset_id,
            SUM(ai.revenue)::numeric AS value,
            COUNT(DISTINCT ai.order_id)::int AS orders,
            ARRAY_AGG(DISTINCT ai.order_id ORDER BY ai.order_id) AS order_ids,
            (
              SELECT jsonb_agg(
                jsonb_build_object('currency', currency_totals.currency, 'revenue', currency_totals.revenue)
                ORDER BY currency_totals.currency
              )
              FROM (
                SELECT ai_currency.asset_id,
                  ai_currency.currency,
                  SUM(ai_currency.revenue)::numeric AS revenue
                FROM allocated_order_items ai_currency
                WHERE ai_currency.asset_id = ai.asset_id
                GROUP BY ai_currency.asset_id, ai_currency.currency
              ) currency_totals
            ) AS currency_values
          FROM allocated_order_items ai
          WHERE ai.asset_id IS NOT NULL
          GROUP BY ai.asset_id
        )
        SELECT i.id::text AS asset_id,
          COALESCE(NULLIF(BTRIM(i.title), ''), 'Untitled') AS name,
          COALESCE(NULLIF(BTRIM(i.filename), ''), '—') AS filename,
          COALESCE(NULLIF(BTRIM(i.type), ''), NULLIF(BTRIM(i.mime_type), ''), 'Unclassified') AS asset_type,
          COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized') AS category,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          i.status,
          i.created_at AS uploaded_date,
          COALESCE(NULLIF(BTRIM(u.username), ''), 'Unknown') AS contributor,
          sold_asset_totals.value,
          sold_asset_totals.orders,
          sold_asset_totals.order_ids,
          sold_asset_totals.currency_values,
          COALESCE((
            SELECT COUNT(*)::int
            FROM downloads d
            LEFT JOIN orders o ON o.id = d.order_id
            WHERE d.image_id = i.id
            ${downloadFilterSql ? downloadFilterSql.replace(/^WHERE\s+/i, "AND ") : ""}
          ), 0)::int AS downloads
        FROM sold_asset_totals
        JOIN images i ON i.id = sold_asset_totals.asset_id
        LEFT JOIN users u ON u.id = i.uploaded_by
        WHERE i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        ORDER BY sold_asset_totals.value DESC, i.title ASC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(o.customer_name, ''), u.username, 'Unknown') AS name, COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid'))::int AS value
        FROM orders o
        LEFT JOIN users u ON u.id = o.customer_id
        ${filterSql}
        GROUP BY COALESCE(NULLIF(o.customer_name, ''), u.username, 'Unknown')
        HAVING COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid')) > 0
        ORDER BY value DESC
        LIMIT 8
      `, values),
      pool.query(`
        SELECT
          COALESCE(NULLIF(o.customer_name, ''), u.username, 'Unknown') AS name,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS revenue,
          COUNT(DISTINCT o.id) FILTER (WHERE o.order_status IN ('completed', 'paid'))::int AS orders
        FROM orders o
        LEFT JOIN users u ON u.id = o.customer_id
        ${filterSql}
        GROUP BY COALESCE(NULLIF(o.customer_name, ''), u.username, 'Unknown'),
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING COUNT(DISTINCT o.id) FILTER (WHERE o.order_status IN ('completed', 'paid')) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        SELECT COALESCE(o.customer_country, 'Unknown') AS name,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS value
        FROM orders o
        ${filterSql}
        GROUP BY o.customer_country
        ORDER BY value DESC
        LIMIT 8
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(o.customer_country, ''), 'Unknown') AS country,
          COALESCE(NULLIF(o.customer_state, ''), '—') AS state,
          COALESCE(NULLIF(o.customer_city, ''), '—') AS city,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS revenue,
          COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid'))::int AS orders
        FROM orders o
        ${filterSql}
        GROUP BY o.customer_country, o.customer_state, o.customer_city,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid')) > 0
        ORDER BY revenue DESC, orders DESC, country ASC, state ASC, city ASC, currency ASC
      `, values),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(i.upload_location_country), ''), 'Unknown') AS country,
          COALESCE(NULLIF(BTRIM(i.upload_location_state), ''), '—') AS state,
          COALESCE(NULLIF(BTRIM(i.upload_location_city), ''), '—') AS city,
          i.upload_location_latitude AS latitude,
          i.upload_location_longitude AS longitude,
          COUNT(*)::int AS uploads
        FROM contributor_asset_upload_history i
        WHERE ${pendingAssetsDateClause}
        GROUP BY
          COALESCE(NULLIF(BTRIM(i.upload_location_country), ''), 'Unknown'),
          COALESCE(NULLIF(BTRIM(i.upload_location_state), ''), '—'),
          COALESCE(NULLIF(BTRIM(i.upload_location_city), ''), '—'),
          i.upload_location_latitude,
          i.upload_location_longitude
        ORDER BY uploads DESC, country ASC, state ASC, city ASC
      `, values),
      pool.query(`
        SELECT 'Pending assets' AS name, COUNT(*)::text AS value
        FROM images WHERE status ILIKE 'pending'
        HAVING COUNT(*) > 0
        UNION ALL
        SELECT 'Failed payments', COUNT(*)::text
        FROM orders WHERE LOWER(COALESCE(payment_status, '')) IN ('failed', 'rejected')
        HAVING COUNT(*) > 0
      `),
      pool.query(`
        SELECT COALESCE(i.title, 'Untitled') AS name,
          COUNT(*)::int AS value,
          ${previousAssetDownloadValueSql} AS "previousValue"
        FROM downloads d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN orders o ON o.id = d.order_id
        ${downloadFilterSql}
        GROUP BY i.id, COALESCE(i.title, 'Untitled')
        ORDER BY value DESC, i.id DESC
        LIMIT 8
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS name,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS value,
          COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid'))::int AS "completedOrders",
          (
            COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)
            - COALESCE(SUM(refund_totals.approved_amount), 0)
          )::numeric AS "netRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= date_trunc('hour', CURRENT_TIMESTAMP)
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "revenueThisHour",
          COALESCE(SUM(CASE
            WHEN o.created_at >= CURRENT_TIMESTAMP - INTERVAL '60 minutes'
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "revenueLast60Minutes",
          COALESCE(SUM(CASE
            WHEN o.created_at::date = CURRENT_DATE AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "todaysRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "revenueLast24Hours",
          COALESCE(SUM(CASE
            WHEN o.created_at::date = CURRENT_DATE - INTERVAL '1 day'
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "yesterdaysRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at::date >= date_trunc('week', CURRENT_DATE)::date
              AND o.created_at::date <= CURRENT_DATE
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "weeklyRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at::date >= (date_trunc('week', CURRENT_DATE)::date - 7)
              AND o.created_at::date < date_trunc('week', CURRENT_DATE)::date
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "lastWeekRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= date_trunc('month', CURRENT_DATE) AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "monthlyRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month')
              AND o.created_at < date_trunc('month', CURRENT_DATE)
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "lastMonthRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at::date >= ${currentFinancialQuarterStart}::date
              AND o.created_at::date <= CURRENT_DATE
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "currentQuarterRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= (${currentFinancialQuarterStart} - INTERVAL '3 months')
              AND o.created_at < ${currentFinancialQuarterStart}
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "lastQuarterRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at::date >= ${currentFinancialYearStart}
              AND o.created_at::date <= CURRENT_DATE
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "yearlyRevenue",
          COALESCE(SUM(CASE
            WHEN o.created_at >= ${previousFinancialYearStart}
              AND o.created_at < ${currentFinancialYearStart}
              AND o.order_status IN ('completed', 'paid')
              THEN o.total_amount ELSE 0 END
          ), 0)::numeric AS "lastYearRevenue"
        FROM orders o
        LEFT JOIN (
          SELECT order_id, SUM(amount) AS approved_amount
          FROM refunds
          WHERE LOWER(COALESCE(status, '')) = 'approved'
          GROUP BY order_id
        ) refund_totals ON refund_totals.order_id = o.id
        ${filterSql}
        GROUP BY COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING COUNT(*) FILTER (WHERE o.order_status IN ('completed', 'paid')) > 0
        ORDER BY value DESC, name
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown') AS name,
        COALESCE(SUM(ai.revenue), 0)::numeric AS value,
        COUNT(DISTINCT ai.order_id)::int AS orders
        FROM allocated_order_items ai
        GROUP BY COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown')
        HAVING SUM(ai.revenue) > 0
        ORDER BY value DESC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(o.payment_gateway, ''), 'Unknown') AS name,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS value,
          COUNT(DISTINCT o.id) FILTER (WHERE o.order_status IN ('completed', 'paid'))::int AS orders
        FROM orders o
        ${filterSql}
        GROUP BY COALESCE(NULLIF(o.payment_gateway, ''), 'Unknown')
        HAVING SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END) > 0
        ORDER BY value DESC
      `, values),
      pool.query(`
        SELECT o.coupon_code AS name,
          COALESCE(SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END), 0)::numeric AS value
        FROM orders o
        ${filterSql ? `${filterSql} AND` : "WHERE"} NULLIF(TRIM(o.coupon_code), '') IS NOT NULL
        GROUP BY o.coupon_code
        HAVING SUM(CASE WHEN o.order_status IN ('completed', 'paid') THEN o.total_amount ELSE 0 END) > 0
        ORDER BY value DESC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        , contributor_asset_counts AS (
          SELECT
            i.uploaded_by AS contributor_id,
            COUNT(*)::int AS uploads,
            COUNT(*) FILTER (WHERE i.status ILIKE ANY(ARRAY['approved', 'published', 'live']))::int AS "approvedAssets"
          FROM images i
          GROUP BY i.uploaded_by
        )
        SELECT COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown') AS name,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue,
          COUNT(DISTINCT ai.order_id)::int AS orders,
          COALESCE(MAX(contributor_assets."approvedAssets"), 0)::int AS "approvedAssets",
          COALESCE(MAX(contributor_assets.uploads), 0)::int AS uploads
        FROM allocated_order_items ai
        JOIN images approved_asset
          ON approved_asset.id = ai.asset_id
          AND approved_asset.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        LEFT JOIN order_items contributor_order_item ON contributor_order_item.id = ai.order_item_id
        LEFT JOIN contributor_asset_counts contributor_assets
          ON contributor_assets.contributor_id = contributor_order_item.contributor_id
        GROUP BY COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown'), ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown') AS name,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue
        FROM allocated_order_items ai
        GROUP BY COALESCE(NULLIF(BTRIM(ai.contributor_username), ''), 'Unknown'), ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.title), ''), 'Untitled') AS name,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue
        FROM allocated_order_items ai
        LEFT JOIN images i ON i.id = ai.asset_id
        GROUP BY COALESCE(NULLIF(BTRIM(ai.title), ''), 'Untitled'),
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned'),
          ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY name ASC, collection ASC, currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue,
          COUNT(DISTINCT ai.order_id)::int AS orders
        FROM allocated_order_items ai
        LEFT JOIN images i ON i.id = ai.asset_id
        GROUP BY COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned'), ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY collection ASC, ai.currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS name,
          COUNT(DISTINCT ai.order_id)::int AS value
        FROM allocated_order_items ai
        LEFT JOIN images i ON i.id = ai.asset_id
        GROUP BY COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned')
        ORDER BY value DESC, name ASC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(o.customer_country), ''), 'Unknown') AS name,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          SUM(o.total_amount)::numeric AS revenue,
          COUNT(*)::int AS orders
        FROM orders o
        ${filterSql}
        ${filterSql ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
        GROUP BY COALESCE(NULLIF(BTRIM(o.customer_country), ''), 'Unknown'),
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING SUM(o.total_amount) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(o.customer_country), ''), 'Unknown') AS country,
          COALESCE(NULLIF(BTRIM(o.customer_state), ''), 'Unknown') AS state,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          SUM(o.total_amount)::numeric AS revenue,
          COUNT(*)::int AS orders
        FROM orders o
        ${filterSql}
        ${filterSql ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
        GROUP BY COALESCE(NULLIF(BTRIM(o.customer_country), ''), 'Unknown'),
          COALESCE(NULLIF(BTRIM(o.customer_state), ''), 'Unknown'),
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING SUM(o.total_amount) > 0
        ORDER BY country ASC, state ASC, currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown') AS name,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue,
          COUNT(DISTINCT ai.order_id)::int AS orders
        FROM allocated_order_items ai
        GROUP BY COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown'), ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        SELECT COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown') AS name,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          ai.currency,
          SUM(ai.revenue)::numeric AS revenue,
          COUNT(DISTINCT ai.order_id)::int AS orders
        FROM allocated_order_items ai
        LEFT JOIN images i ON i.id = ai.asset_id
        GROUP BY COALESCE(NULLIF(BTRIM(ai.license), ''), 'Unknown'),
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned'),
          ai.currency
        HAVING SUM(ai.revenue) > 0
        ORDER BY name ASC, collection ASC, currency ASC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(o.payment_gateway), ''), 'Unknown') AS name,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          SUM(o.total_amount)::numeric AS revenue,
          COUNT(DISTINCT o.id)::int AS orders
        FROM orders o
        ${filterSql}
        ${filterSql ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
        GROUP BY COALESCE(NULLIF(BTRIM(o.payment_gateway), ''), 'Unknown'),
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING SUM(o.total_amount) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        SELECT COALESCE(NULLIF(BTRIM(o.coupon_code), ''), 'Unknown') AS name,
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          SUM(o.total_amount)::numeric AS revenue
        FROM orders o
        ${filterSql ? `${filterSql} AND` : "WHERE"} NULLIF(BTRIM(o.coupon_code), '') IS NOT NULL
          AND o.order_status IN ('completed', 'paid')
        GROUP BY COALESCE(NULLIF(BTRIM(o.coupon_code), ''), 'Unknown'),
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR')
        HAVING SUM(o.total_amount) > 0
        ORDER BY name ASC, currency ASC
      `, values),
      pool.query(`
        SELECT DATE(d.downloaded_at) AS label, COUNT(*)::int AS value
        FROM downloads d LEFT JOIN orders o ON o.id = d.order_id
        ${downloadFilterSql}
        GROUP BY DATE(d.downloaded_at)
        ORDER BY DATE(d.downloaded_at)
      `, values),
      pool.query(`
        WITH current_category_downloads AS (
          SELECT COALESCE(
              NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized'), ',', 1)), ''),
              'Uncategorized'
            ) AS name,
            COUNT(*)::int AS value
          FROM downloads d
          LEFT JOIN images i ON i.id = d.image_id
          LEFT JOIN orders o ON o.id = d.order_id
          ${downloadFilterSql}
          GROUP BY COALESCE(
            NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized'), ',', 1)), ''),
            'Uncategorized'
          )
        ),
        previous_category_downloads AS (
          SELECT COALESCE(
              NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized'), ',', 1)), ''),
              'Uncategorized'
            ) AS name,
            COUNT(*)::int AS value
          FROM downloads d
          LEFT JOIN images i ON i.id = d.image_id
          LEFT JOIN orders o ON o.id = d.order_id
          ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
          GROUP BY COALESCE(
            NULLIF(BTRIM(SPLIT_PART(COALESCE(NULLIF(BTRIM(i.category), ''), 'Uncategorized'), ',', 1)), ''),
            'Uncategorized'
          )
        )
        SELECT COALESCE(current_category.name, previous_category.name) AS name,
          COALESCE(current_category.value, 0)::int AS value,
          previous_category.value AS "previousValue"
        FROM current_category_downloads current_category
        FULL OUTER JOIN previous_category_downloads previous_category USING (name)
        ORDER BY COALESCE(current_category.value, 0) DESC, name ASC
      `, values),
      pool.query(`
        ${allocatedOrderItemRevenueCte}
        ${contributorOrderTotalsCte}
        SELECT ${buildContributorDisplayNameSql("order_identity")} AS name,
          COUNT(*)::int AS value,
          COALESCE(MAX(contributor_order_totals.orders), 0)::int AS orders
        FROM downloads d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN users contributor ON contributor.id = i.uploaded_by
        LEFT JOIN LATERAL (
          SELECT oi.contributor_username
          FROM order_items oi
          WHERE oi.asset_id = i.id
            AND NULLIF(BTRIM(oi.contributor_username), '') IS NOT NULL
          ORDER BY oi.id DESC
          LIMIT 1
        ) order_identity ON TRUE
        LEFT JOIN contributor_order_totals
          ON contributor_order_totals.name = ${buildContributorDisplayNameSql("order_identity")}
        LEFT JOIN orders o ON o.id = d.order_id
        ${downloadFilterSql}
        GROUP BY ${buildContributorDisplayNameSql("order_identity")}
        ORDER BY value DESC, name ASC
      `, values),
      pool.query(`
        SELECT ${buildContributorDisplayNameSql("order_identity")} AS name,
          COUNT(*)::int AS value,
          COUNT(DISTINCT d.order_id)::int AS orders
        FROM downloads d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN users contributor ON contributor.id = i.uploaded_by
        LEFT JOIN LATERAL (
          SELECT oi.contributor_username
          FROM order_items oi
          WHERE oi.asset_id = i.id
            AND NULLIF(BTRIM(oi.contributor_username), '') IS NOT NULL
          ORDER BY oi.id DESC
          LIMIT 1
        ) order_identity ON TRUE
        LEFT JOIN orders o ON o.id = d.order_id
        ${previousDownloadFilterSql}
        GROUP BY ${buildContributorDisplayNameSql("order_identity")}
        ORDER BY value DESC, name ASC
      `, values),
      pool.query(buildAssetOrderDownloadBreakdownSql({
        orderFilterSql: filterSql,
        downloadFilterSql
      }), values),
      pool.query(buildAssetOrderDownloadBreakdownSql({
        orderFilterSql: previousAssetOrderFilterSql,
        downloadFilterSql: comparablePreviousDownloadFilterSql
      }), values),
      pool.query(`
        SELECT COALESCE(customer.username, 'Unknown') AS name,
          COUNT(*)::int AS value,
          COUNT(DISTINCT d.order_id)::int AS orders
        FROM downloads d
        LEFT JOIN users customer ON customer.id = d.user_id
        LEFT JOIN orders o ON o.id = d.order_id
        ${downloadFilterSql}
        GROUP BY COALESCE(customer.username, 'Unknown')
        ORDER BY value DESC
      `, values),
      pool.query(`
        SELECT COALESCE(
            NULLIF(BTRIM(d.country), ''),
            NULLIF(BTRIM(o.customer_country), ''),
            NULLIF(BTRIM(customer.country), ''),
            'Unknown'
          ) AS name,
          COUNT(*)::int AS value
        FROM actual_download_events d
        LEFT JOIN orders o ON o.id = d.order_id
        LEFT JOIN users customer ON customer.id = d.user_id
        ${downloadFilterSql}
        GROUP BY COALESCE(
          NULLIF(BTRIM(d.country), ''),
          NULLIF(BTRIM(o.customer_country), ''),
          NULLIF(BTRIM(customer.country), ''),
          'Unknown'
        )
        ORDER BY value DESC
        LIMIT 8
      `, values),
      range === "lifetime"
        ? pool.query(`
          SELECT COALESCE(i.title, 'Untitled') AS name, COALESCE(i.views, 0)::int AS value,
            NULL::int AS "previousValue"
          FROM images i
          WHERE i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
          ORDER BY COALESCE(i.views, 0) DESC
          LIMIT 8
        `)
        : pool.query(`
          SELECT
            COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS name,
            COUNT(*)::int AS value,
            ${previousAssetViewsSql} AS "previousValue"
          FROM activity_events view_event
          JOIN images i ON i.id = view_event.asset_id
          WHERE view_event.event_type = 'ASSET_VIEWED'
            AND ${assetViewsDateClause}
            AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
          GROUP BY i.id, i.title, i.filename
          ORDER BY value DESC, i.id DESC
          LIMIT 8
        `, assetViewsDateValues),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS name,
          COUNT(*)::int AS value,
          ${previousAssetLikesSql} AS "previousValue"
        FROM activity_events like_event
        JOIN images i ON i.id = like_event.asset_id
        WHERE like_event.event_type = 'ASSET_LIKED'
          AND ${assetLikesDateClause}
          AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        GROUP BY i.id, i.title, i.filename
        ORDER BY value DESC, i.id DESC
        LIMIT 8
      `, assetLikesDateValues),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS name,
          COUNT(*)::int AS value,
          ${previousAssetLikesSql} AS "previousValue"
        FROM activity_events like_event
        JOIN images i ON i.id = like_event.asset_id
        WHERE like_event.event_type = 'ASSET_LIKED'
          AND ${assetLikesDateClause}
          AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        GROUP BY i.id, i.title, i.filename
        ORDER BY value ASC, i.id ASC
        LIMIT 8
      `, assetLikesDateValues),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS name,
          COUNT(*)::int AS value,
          ${previousAssetFavoritesSql} AS "previousValue"
        FROM activity_events favorite_event
        JOIN images i ON i.id = favorite_event.asset_id
        WHERE favorite_event.event_type = 'ASSET_FAVORITED'
          AND ${assetFavoritesDateClause}
          AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        GROUP BY i.id, i.title, i.filename
        ORDER BY value DESC, i.id DESC
        LIMIT 8
      `, assetFavoritesDateValues),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(i.title), ''), NULLIF(BTRIM(i.filename), ''), 'Untitled') AS name,
          COUNT(*)::int AS value,
          ${previousAssetSharesSql} AS "previousValue"
        FROM activity_events share_event
        JOIN images i ON i.id = share_event.asset_id
        WHERE share_event.event_type = 'ASSET_SHARED'
          AND ${assetSharesDateClause}
          AND i.status ILIKE ANY(ARRAY['approved', 'published', 'live'])
        GROUP BY i.id, i.title, i.filename
        ORDER BY value DESC, i.id DESC
        LIMIT 8
      `, assetSharesDateValues),
      pool.query(`
        SELECT default_currency, inr_amount, usd_amount, eur_amount, custom_currency_rows
        FROM pricing_settings
        ORDER BY id DESC
        LIMIT 1
      `),
      pool.query(`
        WITH paid_orders AS (
          SELECT
            o.customer_id,
            COALESCE(
              NULLIF(UPPER(BTRIM(o.currency)), ''),
              NULLIF(UPPER(BTRIM(settings.default_currency)), ''),
              'INR'
            ) AS currency,
            COALESCE(o.total_amount, 0)::numeric AS total_amount,
            o.created_at
          FROM orders o
          LEFT JOIN (
            SELECT default_currency
            FROM pricing_settings
            ORDER BY id DESC
            LIMIT 1
          ) settings ON TRUE
          WHERE LOWER(COALESCE(o.order_status, '')) IN ('completed', 'paid')
            AND o.customer_id IS NOT NULL
            AND o.created_at IS NOT NULL
            AND o.created_at <= CURRENT_TIMESTAMP
        ),
        lifetime_metrics AS (
          SELECT
            currency,
            COALESCE(SUM(total_amount), 0)::numeric AS lifetime_revenue,
            COUNT(*)::numeric AS lifetime_orders,
            COUNT(DISTINCT customer_id)::numeric AS lifetime_unique_customers
          FROM paid_orders
          GROUP BY currency
        ),
        customer_lifespans AS (
          SELECT
            currency,
            customer_id,
            MIN(created_at) AS first_purchase_at,
            MAX(created_at) AS last_purchase_at
          FROM paid_orders
          GROUP BY currency, customer_id
        ),
        lifespan_metrics AS (
          SELECT
            currency,
            AVG(GREATEST(
              EXTRACT(EPOCH FROM (
                CASE
                  WHEN last_purchase_at <= CURRENT_TIMESTAMP - INTERVAL '12 months'
                    THEN last_purchase_at + INTERVAL '12 months'
                  ELSE CURRENT_TIMESTAMP
                END - first_purchase_at
              )) / 31557600.0,
              0
            ))::numeric AS average_lifespan_years
          FROM customer_lifespans
          GROUP BY currency
        )
        SELECT
          lifetime_metrics.currency AS name,
          lifetime_metrics.lifetime_revenue,
          lifetime_metrics.lifetime_orders,
          lifetime_metrics.lifetime_unique_customers,
          COALESCE(lifespan_metrics.average_lifespan_years, 0)::numeric AS "averageLifespanYears",
          CASE
            WHEN lifetime_metrics.lifetime_orders > 0
              AND lifetime_metrics.lifetime_unique_customers > 0
              AND lifespan_metrics.average_lifespan_years > 0
            THEN ROUND(
              (lifetime_metrics.lifetime_revenue / lifetime_metrics.lifetime_orders)
              * (
                lifetime_metrics.lifetime_orders
                / lifetime_metrics.lifetime_unique_customers
                / lifespan_metrics.average_lifespan_years
              )
              * lifespan_metrics.average_lifespan_years,
              2
            )
            WHEN lifetime_metrics.lifetime_orders > 0
              AND lifetime_metrics.lifetime_unique_customers > 0
            THEN ROUND(
              lifetime_metrics.lifetime_revenue / lifetime_metrics.lifetime_unique_customers,
              2
            )
            ELSE 0::numeric
          END AS "customerLifetimeValue"
        FROM lifetime_metrics
        LEFT JOIN lifespan_metrics ON lifespan_metrics.currency = lifetime_metrics.currency
        ORDER BY lifetime_metrics.currency
      `),
      pool.query(`${subscriptionUsageCte},
        run_rate_subscription_rows AS (
          SELECT amount, exchange_rate, duration_months, status
          FROM subscription_usage
          WHERE ${subscriptionRunRateEligibleClause}
            AND ${subscriptionUsageCreatedDateClause}
        )
        SELECT
          COALESCE(SUM(amount * COALESCE(exchange_rate, 1) / duration_months)
            FILTER (WHERE duration_months > 0), 0)::numeric AS "monthlyRecurringRevenue",
          COALESCE(SUM(amount * COALESCE(exchange_rate, 1) / duration_months * 12)
            FILTER (WHERE duration_months > 0), 0)::numeric AS "annualRecurringRevenue",
          COUNT(*) FILTER (WHERE status = 'active')::int AS "activeSubscriptions",
          (
            SELECT COUNT(*)::int
            FROM subscription_usage
            WHERE status = 'completed'
              AND ${subscriptionUsageCreatedDateClause}
          ) AS "completedSubscriptions",
          (
            SELECT COUNT(*)::int
            FROM subscription_usage
            WHERE status IN ('active', 'completed', 'expired')
              AND custom_end_date IS NOT NULL
              AND custom_end_date < CURRENT_DATE
              AND NOT (download_limit > 0 AND used_downloads >= download_limit)
              AND ${subscriptionEndDateClause}
          ) AS "expiredSubscriptions",
          (
            SELECT COUNT(*)::int
            FROM activity_events ae
            WHERE ae.event_type = 'SUBSCRIPTION_CANCELLED'
              AND ${subscriptionCancellationDateClause}
          ) AS "subscriptionCancellations"
        FROM run_rate_subscription_rows
      `, values),
      pool.query(`${subscriptionUsageCte}
        SELECT
          currency AS name,
          COALESCE(SUM(amount / duration_months)
            FILTER (WHERE ${subscriptionRunRateEligibleClause} AND duration_months > 0), 0)::numeric AS "monthlyRecurringRevenue",
          COALESCE(SUM(amount / duration_months * 12)
            FILTER (WHERE ${subscriptionRunRateEligibleClause} AND duration_months > 0), 0)::numeric AS "annualRecurringRevenue",
          COALESCE(SUM(amount / duration_months)
            FILTER (WHERE ${subscriptionRunRateEligibleClause}
              AND duration_months > 0
              AND ${subscriptionUsageCreatedDateClause}), 0)::numeric AS "selectedRangeMonthlyRecurringRevenue",
          COALESCE(SUM(amount / duration_months * 12)
            FILTER (WHERE ${subscriptionRunRateEligibleClause}
              AND duration_months > 0
              AND ${subscriptionUsageCreatedDateClause}), 0)::numeric AS "selectedRangeAnnualRecurringRevenue"
        FROM subscription_usage
        GROUP BY currency
        ORDER BY currency
      `, values),
      pool.query(`${subscriptionUsageCte}
        , paid_plan_metrics AS (
          SELECT
            LOWER(COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Unknown')) AS plan_key,
            COALESCE(NULLIF(MIN(BTRIM(cs.base_plan)), ''), 'Unknown') AS name,
            COALESCE(
              NULLIF(UPPER(BTRIM(subscription_payment.currency)), ''),
              NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
              NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
              'INR'
            ) AS currency,
            COUNT(DISTINCT subscription_order.id)
              FILTER (WHERE ${subscriptionPlanPaidOrderClause} AND ${subscriptionOrderDateClause})::int AS orders,
            COUNT(DISTINCT subscription_customer_identity.identity)
              FILTER (WHERE ${subscriptionPlanPaidOrderClause} AND ${subscriptionOrderDateClause})::int AS "payingSubscribers",
            COUNT(DISTINCT cs.id)
              FILTER (WHERE subscription_purchase_activity.has_purchase_activity)::int AS "purchaseActivityCount",
            COALESCE(SUM(CASE
              WHEN subscription_purchase_activity.has_purchase_activity
                AND cs.custom_pricing->>'amount' ~ '^[0-9]+([.][0-9]+)?$'
                THEN (cs.custom_pricing->>'amount')::numeric
              ELSE 0
            END), 0)::numeric AS "recordedPurchaseAmount",
            COALESCE(SUM(CASE
              WHEN ${subscriptionOrderDateClause} AND subscription_payment.id IS NOT NULL
                THEN subscription_payment.amount
              WHEN ${subscriptionOrderDateClause} AND ${subscriptionPlanPaidOrderClause}
                THEN subscription_order.total_amount
              ELSE 0
            END), 0)::numeric AS revenue
          FROM custom_subscriptions cs
          LEFT JOIN orders subscription_order
            ON subscription_order.id = CASE
              WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
                THEN (cs.custom_pricing->>'orderId')::int
              ELSE NULL
            END
          LEFT JOIN LATERAL (
            SELECT payment.id, payment.amount, payment.currency
            FROM payments payment
            WHERE payment.order_id = subscription_order.id
              AND LOWER(COALESCE(payment.status, '')) = 'paid'
            ORDER BY payment.created_at DESC, payment.id DESC
            LIMIT 1
          ) subscription_payment ON TRUE
          LEFT JOIN LATERAL (
            SELECT EXISTS (
              SELECT 1
              FROM jsonb_array_elements(COALESCE(cs.activity_log, '[]'::jsonb)) activity
              WHERE activity->>'event' = 'subscription_purchased'
            ) AS has_purchase_activity
          ) subscription_purchase_activity ON TRUE
          ${subscriptionPlanCustomerIdentityJoin}
          WHERE (${subscriptionCreatedDateClause})
            OR (subscription_order.id IS NOT NULL AND ${subscriptionOrderDateClause})
          GROUP BY 1, 3
          HAVING COUNT(DISTINCT subscription_order.id)
            FILTER (WHERE ${subscriptionPlanPaidOrderClause} AND ${subscriptionOrderDateClause}) > 0
            OR COUNT(*) FILTER (
              WHERE LOWER(COALESCE(cs.status, '')) IN ('active', 'completed', 'expired')
            ) > 0
        ),
        recurring_plan_metrics AS (
          SELECT
            LOWER(COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Unknown')) AS plan_key,
            COALESCE(NULLIF(MIN(BTRIM(cs.base_plan)), ''), 'Unknown') AS name,
            subscription_usage.currency,
            COUNT(DISTINCT subscription_customer_identity.identity)
              FILTER (
                WHERE ${subscriptionPlanRunRateEligibleClause}
                  AND subscription_usage.duration_months > 0
                  AND ${subscriptionUsageCreatedDateClause}
              )::int AS "recurringSubscribers",
            COALESCE(SUM(subscription_usage.amount / subscription_usage.duration_months)
              FILTER (
                WHERE ${subscriptionPlanRunRateEligibleClause}
                  AND subscription_usage.duration_months > 0
                  AND ${subscriptionUsageCreatedDateClause}
              ), 0)::numeric AS "monthlyRecurringRevenue"
          FROM custom_subscriptions cs
          JOIN subscription_usage ON subscription_usage.id = cs.id
          LEFT JOIN orders subscription_order
            ON subscription_order.id = CASE
              WHEN cs.custom_pricing->>'orderId' ~ '^[0-9]+$'
                THEN (cs.custom_pricing->>'orderId')::int
              ELSE NULL
            END
          LEFT JOIN users subscription_customer
            ON subscription_customer.id = COALESCE(cs.customer_id, subscription_order.customer_id)
          ${subscriptionPlanCustomerIdentityLateralJoin}
          WHERE ${subscriptionUsageCreatedDateClause}
          GROUP BY 1, 3
          HAVING COUNT(*) FILTER (
            WHERE ${subscriptionPlanRunRateEligibleClause}
              AND subscription_usage.duration_months > 0
          ) > 0
        )
        SELECT
          COALESCE(paid.name, recurring.name) AS name,
          COALESCE(paid.currency, recurring.currency) AS currency,
          COALESCE(paid.orders, 0)::int AS orders,
          COALESCE(paid."payingSubscribers", 0)::int AS "payingSubscribers",
          COALESCE(recurring."recurringSubscribers", 0)::int AS "recurringSubscribers",
          COALESCE(recurring."monthlyRecurringRevenue", 0)::numeric AS "monthlyRecurringRevenue",
          COALESCE(paid."purchaseActivityCount", 0)::int AS "purchaseActivityCount",
          COALESCE(paid."recordedPurchaseAmount", 0)::numeric AS "recordedPurchaseAmount",
          COALESCE(paid.revenue, 0)::numeric AS revenue
        FROM paid_plan_metrics paid
        FULL OUTER JOIN recurring_plan_metrics recurring
          ON recurring.plan_key = paid.plan_key
          AND recurring.currency = paid.currency
        ORDER BY name, currency
      `, values),
      pool.query(`
        SELECT
          COALESCE(
            NULLIF(BTRIM(subscription_order.customer_country), ''),
            NULLIF(BTRIM(subscription_customer.country), ''),
            'Unknown'
          ) AS country,
          COALESCE(NULLIF(BTRIM(subscription_order.customer_state), ''), '—') AS state,
          COALESCE(NULLIF(BTRIM(subscription_order.customer_city), ''), '—') AS city,
          COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Unknown') AS "planName",
          COALESCE(
            NULLIF(UPPER(BTRIM(subscription_payment.currency)), ''),
            NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
            NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
            'INR'
          ) AS currency,
          COUNT(DISTINCT cs.id)::int AS subscriptions,
          COUNT(DISTINCT subscription_order.id)::int AS orders,
          COALESCE(SUM(CASE
            WHEN ${subscriptionPlanPaidOrderClause}
              THEN COALESCE(subscription_payment.amount, subscription_order.total_amount, 0)
            ELSE 0
          END), 0)::numeric AS revenue
        FROM custom_subscriptions cs
        JOIN orders subscription_order
          ON subscription_order.subscription_id = cs.id
          OR subscription_order.id::text = cs.custom_pricing->>'orderId'
        LEFT JOIN LATERAL (
          SELECT payment.id, payment.amount, payment.currency, payment.gateway
          FROM payments payment
          WHERE payment.order_id = subscription_order.id
            AND LOWER(COALESCE(payment.status, '')) = 'paid'
          ORDER BY payment.created_at DESC, payment.id DESC
          LIMIT 1
        ) subscription_payment ON TRUE
        LEFT JOIN users subscription_customer
        ON subscription_customer.id = COALESCE(cs.customer_id, subscription_order.customer_id)
        ${subscriptionGeographyFilterSql}
        GROUP BY 1, 2, 3, 4, 5
        ORDER BY orders DESC, country ASC, state ASC, city ASC, "planName" ASC, currency ASC
      `, values),
      pool.query(`
        SELECT
          subscription_order.id::text AS "orderId",
          COALESCE(
            NULLIF(BTRIM(subscription_order.order_number), ''),
            CONCAT('Order #', subscription_order.id::text)
          ) AS "orderNumber",
          subscription_order.created_at AS "orderDate",
          COALESCE(
            NULLIF(BTRIM(subscription_order.customer_country), ''),
            NULLIF(BTRIM(subscription_customer.country), ''),
            'Unknown'
          ) AS country,
          COALESCE(NULLIF(BTRIM(subscription_order.customer_state), ''), '—') AS state,
          COALESCE(NULLIF(BTRIM(subscription_order.customer_city), ''), '—') AS city,
          CASE
            WHEN LOWER(COALESCE(subscription_order.order_type, '')) IN ('subscription', 'subscription_download')
              THEN COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Unknown')
            ELSE '—'
          END AS "planName",
          LOWER(COALESCE(NULLIF(BTRIM(subscription_order.order_type), ''), 'unknown')) AS "orderType",
          COALESCE(
            NULLIF(UPPER(BTRIM(subscription_payment.currency)), ''),
            NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
            NULLIF(UPPER(BTRIM(cs.custom_pricing->>'currency')), ''),
            'INR'
          ) AS currency,
          COALESCE(
            subscription_order.total_amount,
            subscription_payment.amount,
            0
          )::numeric AS amount,
          LOWER(COALESCE(
            NULLIF(BTRIM(cs.status), ''),
            NULLIF(BTRIM(subscription_order.order_status), ''),
            'unknown'
          )) AS "subscriptionStatus",
          COALESCE(NULLIF(BTRIM(subscription_order.order_status), ''), 'Unknown') AS "orderStatus",
          COALESCE(
            NULLIF(BTRIM(subscription_order.payment_status), ''),
            NULLIF(BTRIM(subscription_payment.status), ''),
            CASE WHEN subscription_payment.id IS NULL THEN 'No payment record' ELSE 'Unknown' END
          ) AS "paymentStatus"
        FROM orders subscription_order
        LEFT JOIN LATERAL (
          SELECT
            cs.id,
            cs.customer_id,
            cs.base_plan,
            cs.status,
            cs.custom_pricing,
            cs.created_at
          FROM custom_subscriptions cs
          WHERE cs.id = subscription_order.subscription_id
            OR subscription_order.id::text = cs.custom_pricing->>'orderId'
          ORDER BY (subscription_order.id::text = cs.custom_pricing->>'orderId') DESC,
            cs.created_at DESC,
            cs.id DESC
          LIMIT 1
        ) cs ON TRUE
        LEFT JOIN LATERAL (
          SELECT payment.id, payment.amount, payment.currency, payment.status, payment.gateway
          FROM payments payment
          WHERE payment.order_id = subscription_order.id
          ORDER BY payment.created_at DESC, payment.id DESC
          LIMIT 1
        ) subscription_payment ON TRUE
        LEFT JOIN users subscription_customer
          ON subscription_customer.id = COALESCE(cs.customer_id, subscription_order.customer_id)
        ${allOrdersGeographyFilterSql}
        ORDER BY subscription_order.created_at DESC, subscription_order.id DESC
      `, values),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(cs.base_plan), ''), 'Unknown') AS name,
          COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
          COUNT(*)::int AS downloads
        FROM downloads subscription_download
        JOIN custom_subscriptions cs ON cs.id = subscription_download.subscription_id
        LEFT JOIN images i ON i.id = subscription_download.image_id
        WHERE ${subscriptionDownloadDateClause}
          AND (cs.custom_start_date IS NULL OR subscription_download.downloaded_at >= cs.custom_start_date)
          AND (cs.custom_end_date IS NULL OR subscription_download.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
        GROUP BY 1, 2
        ORDER BY name, collection
      `, values),
      pool.query(`
        WITH filtered_orders AS (
          SELECT o.*
          FROM orders o
          ${filterSql}
          ${filterSql ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
        ),
        order_item_details AS (
          SELECT
            item.order_id,
            jsonb_agg(
              jsonb_build_object(
                'title', COALESCE(NULLIF(BTRIM(item.title), ''), 'Untitled'),
                'quantity', GREATEST(COALESCE(item.quantity, 1), 0),
                'license', COALESCE(NULLIF(BTRIM(item.license), ''), 'Unknown'),
                'collection', NULLIF(BTRIM(item_image.collection), ''),
                'unitPrice', COALESCE(item.unit_price, 0)::numeric,
                'lineTotal', COALESCE(item.total_price, 0)::numeric,
                'currency', COALESCE(NULLIF(UPPER(BTRIM(item.currency)), ''), 'INR')
              )
              ORDER BY item.id
            ) AS items
          FROM order_items item
          LEFT JOIN images item_image ON item_image.id = item.asset_id
          JOIN filtered_orders filtered_order ON filtered_order.id = item.order_id
          GROUP BY item.order_id
        )
        SELECT
          o.id AS "orderId",
          COALESCE(NULLIF(BTRIM(o.order_number), ''), CONCAT('Order #', o.id)) AS "orderNumber",
          COALESCE(NULLIF(BTRIM(o.customer_name), ''), NULLIF(BTRIM(customer.username), ''), 'Unknown') AS "customerName",
          COALESCE(NULLIF(BTRIM(o.customer_country), ''), 'Unknown') AS country,
          COALESCE(NULLIF(BTRIM(o.customer_state), ''), '—') AS province,
          o.created_at AS "createdAt",
          COALESCE(NULLIF(UPPER(BTRIM(o.currency)), ''), 'INR') AS currency,
          COALESCE(o.subtotal, 0)::numeric AS subtotal,
          COALESCE(o.discount, 0)::numeric AS discount,
          COALESCE(o.tax, 0)::numeric AS tax,
          COALESCE(o.total_amount, 0)::numeric AS amount,
          COALESCE(NULLIF(BTRIM(o.payment_method), ''), 'Unknown') AS "paymentMethod",
          COALESCE(NULLIF(BTRIM(o.payment_gateway), ''), 'Unknown') AS "paymentGateway",
          COALESCE(NULLIF(BTRIM(o.coupon_code), ''), '—') AS "couponCode",
          COALESCE(NULLIF(BTRIM(o.order_type), ''), 'Purchase') AS "orderType",
          COALESCE(NULLIF(BTRIM(o.order_status), ''), 'Unknown') AS "orderStatus",
          COALESCE(NULLIF(BTRIM(o.payment_status), ''), 'Unknown') AS "paymentStatus",
          COALESCE(order_item_details.items, '[]'::jsonb) AS items
        FROM filtered_orders o
        LEFT JOIN users customer ON customer.id = o.customer_id
        LEFT JOIN order_item_details ON order_item_details.order_id = o.id
        ORDER BY o.total_amount DESC, o.created_at DESC, o.id DESC
      `, values),
      pool.query(`
        SELECT
          COALESCE(subscription_order.id::text, NULLIF(BTRIM(subscription.custom_pricing->>'orderId'), '')) AS "orderId",
          COALESCE(
            NULLIF(BTRIM(subscription_order.order_number), ''),
            NULLIF(BTRIM(subscription.custom_pricing->>'orderNumber'), ''),
            CASE
              WHEN COALESCE(subscription_order.id::text, NULLIF(BTRIM(subscription.custom_pricing->>'orderId'), '')) IS NULL
                THEN 'No linked order'
              ELSE CONCAT('Order #', COALESCE(subscription_order.id::text, subscription.custom_pricing->>'orderId'))
            END
          ) AS "orderNumber",
          COALESCE(NULLIF(BTRIM(subscription.customer_name), ''), NULLIF(BTRIM(customer.username), ''), 'Unknown') AS "customerName",
          COALESCE(NULLIF(BTRIM(subscription_order.customer_country), ''), 'Unknown') AS country,
          COALESCE(NULLIF(BTRIM(subscription_order.customer_state), ''), '—') AS province,
          subscription.created_at AS "createdAt",
          subscription.id AS "subscriptionId",
          COALESCE(NULLIF(BTRIM(subscription.base_plan), ''), 'Unknown') AS "planName",
          COALESCE(NULLIF(BTRIM(subscription.custom_duration), ''), 'Unknown') AS duration,
          subscription.custom_start_date AS "startDate",
          subscription.custom_end_date AS "endDate",
          COALESCE(NULLIF(BTRIM(subscription.status), ''), 'Unknown') AS "subscriptionStatus",
          COALESCE(
            NULLIF(UPPER(BTRIM(subscription.custom_pricing->>'currency')), ''),
            NULLIF(UPPER(BTRIM(subscription_order.currency)), ''),
            NULLIF(UPPER(BTRIM(subscription_payment.currency)), ''),
            'INR'
          ) AS currency,
          COALESCE(
            subscription_order.subtotal,
            CASE WHEN subscription.custom_pricing->>'amount' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (subscription.custom_pricing->>'amount')::numeric END,
            subscription_payment.amount,
            0
          )::numeric AS subtotal,
          COALESCE(subscription_order.discount, 0)::numeric AS discount,
          COALESCE(subscription_order.tax, 0)::numeric AS tax,
          COALESCE(
            subscription_order.total_amount,
            CASE WHEN subscription.custom_pricing->>'amount' ~ '^-?[0-9]+([.][0-9]+)?$'
              THEN (subscription.custom_pricing->>'amount')::numeric END,
            subscription_payment.amount,
            0
          )::numeric AS amount,
          COALESCE(NULLIF(BTRIM(subscription_order.payment_method), ''), 'Unknown') AS "paymentMethod",
          COALESCE(
            NULLIF(BTRIM(subscription_order.payment_gateway), ''),
            NULLIF(BTRIM(subscription_payment.gateway), ''),
            'Unknown'
          ) AS "paymentGateway",
          COALESCE(
            NULLIF(BTRIM(subscription_order.coupon_code), ''),
            NULLIF(BTRIM(subscription.custom_pricing->>'couponCode'), ''),
            '—'
          ) AS "couponCode",
          COALESCE(
            NULLIF(BTRIM(subscription_order.order_status), ''),
            CASE WHEN subscription_order.id IS NULL THEN 'No linked order' ELSE 'Unknown' END
          ) AS "orderStatus",
          COALESCE(
            NULLIF(BTRIM(subscription_order.payment_status), ''),
            NULLIF(BTRIM(subscription_payment.status), ''),
            CASE WHEN subscription_payment.order_id IS NULL THEN 'No payment record' ELSE 'Unknown' END
          ) AS "paymentStatus"
        FROM custom_subscriptions subscription
        LEFT JOIN users customer ON customer.id = subscription.customer_id
        LEFT JOIN LATERAL (
          SELECT candidate_order.*
          FROM orders candidate_order
          WHERE candidate_order.id::text = subscription.custom_pricing->>'orderId'
            OR candidate_order.subscription_id = subscription.id
          ORDER BY (candidate_order.id::text = subscription.custom_pricing->>'orderId') DESC,
            candidate_order.created_at DESC,
            candidate_order.id DESC
          LIMIT 1
        ) subscription_order ON TRUE
        LEFT JOIN LATERAL (
          SELECT candidate_payment.*
          FROM payments candidate_payment
          WHERE candidate_payment.order_id = subscription_order.id
            OR candidate_payment.order_id::text = subscription.custom_pricing->>'orderId'
          ORDER BY candidate_payment.created_at DESC
          LIMIT 1
        ) subscription_payment ON TRUE
        ${subscriptionOrderFilterSql}
        ORDER BY subscription.created_at DESC, subscription.id DESC
      `, values),
      pool.query(`
        SELECT
          COALESCE(NULLIF(BTRIM(o.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS name,
          COUNT(DISTINCT o.id)::int AS orders
        FROM orders o
        LEFT JOIN users u ON u.id = o.customer_id
        ${filterSql}
        ${filterSql ? "AND" : "WHERE"} o.order_status IN ('completed', 'paid')
          AND o.customer_id IS NOT NULL
        GROUP BY o.customer_id,
          COALESCE(NULLIF(BTRIM(o.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown')
        ORDER BY orders DESC, name ASC
      `, values),
      pool.query(`
        WITH recent_orders AS (
          SELECT
            o.customer_id,
            COALESCE(NULLIF(BTRIM(o.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS name,
            o.created_at
          FROM orders o
          LEFT JOIN users u ON u.id = o.customer_id
          WHERE o.order_status IN ('completed', 'paid')
            AND o.customer_id IS NOT NULL
            AND o.created_at >= CURRENT_TIMESTAMP - INTERVAL '12 months'
            AND o.created_at <= CURRENT_TIMESTAMP
        ),
        vip_customers AS (
          SELECT
            customer_id,
            MAX(name) AS name,
            COUNT(*)::int AS orders,
            MIN(created_at) AS "firstOrderAt",
            MAX(created_at) AS "lastOrderAt"
          FROM recent_orders
          GROUP BY customer_id
          HAVING COUNT(*) >= 1000
        ),
        customers AS (
          SELECT customer_id, MAX(name) AS name
          FROM recent_orders
          GROUP BY customer_id
        ),
        week_series AS (
          SELECT week_start
          FROM generate_series(
            date_trunc('week', CURRENT_TIMESTAMP) - INTERVAL '11 weeks',
            date_trunc('week', CURRENT_TIMESTAMP),
            INTERVAL '1 week'
          ) AS week_series(week_start)
        ),
        customer_week_counts AS (
          SELECT
            customer_id,
            MAX(name) AS name,
            date_trunc('week', created_at) AS week_start,
            COUNT(*)::int AS orders
          FROM recent_orders
          GROUP BY customer_id, date_trunc('week', created_at)
        ),
        customer_week_matrix AS (
          SELECT
            customers.customer_id,
            customers.name,
            week_series.week_start,
            COALESCE(customer_week_counts.orders, 0)::int AS orders
          FROM customers
          CROSS JOIN week_series
          LEFT JOIN customer_week_counts
            ON customer_week_counts.customer_id = customers.customer_id
            AND customer_week_counts.week_start = week_series.week_start
        ),
        loyal_customers AS (
          SELECT
            customer_id,
            MAX(name) AS name,
            COUNT(*)::int AS "weeksChecked",
            COUNT(*) FILTER (WHERE orders >= 2)::int AS "weeksWithTwoOrMoreOrders",
            MIN(orders)::int AS "minimumOrdersPerWeek",
            MAX(orders)::int AS "maximumOrdersPerWeek",
            ROUND(AVG(orders), 2)::numeric AS "averageOrdersPerWeek"
          FROM customer_week_matrix
          GROUP BY customer_id
          HAVING MIN(orders) >= 2
        ),
        all_customer_orders AS (
          SELECT
            o.customer_id,
            COALESCE(NULLIF(BTRIM(o.customer_name), ''), NULLIF(BTRIM(u.username), ''), 'Unknown') AS name,
            o.created_at
          FROM orders o
          LEFT JOIN users u ON u.id = o.customer_id
          WHERE o.order_status IN ('completed', 'paid')
            AND o.customer_id IS NOT NULL
            AND o.created_at <= CURRENT_TIMESTAMP
        ),
        monthly_customer_orders AS (
          SELECT
            customer_id,
            MAX(name) AS name,
            date_trunc('month', created_at) AS month_start,
            COUNT(*)::int AS orders
          FROM all_customer_orders
          GROUP BY customer_id, date_trunc('month', created_at)
        ),
        repeat_customers AS (
          SELECT
            customer_id,
            MAX(name) AS name,
            MAX(orders) FILTER (
              WHERE month_start = date_trunc('month', CURRENT_TIMESTAMP)
            )::int AS "currentMonthOrders",
            MAX(orders) FILTER (
              WHERE month_start = date_trunc('month', CURRENT_TIMESTAMP) - INTERVAL '1 month'
            )::int AS "previousMonthOrders",
            date_trunc('month', CURRENT_TIMESTAMP) AS "currentMonthStart",
            date_trunc('month', CURRENT_TIMESTAMP) - INTERVAL '1 month' AS "previousMonthStart"
          FROM monthly_customer_orders
          GROUP BY customer_id
          HAVING COALESCE(MAX(orders) FILTER (
            WHERE month_start = date_trunc('month', CURRENT_TIMESTAMP)
          ), 0) >= 1
          AND COALESCE(MAX(orders) FILTER (
            WHERE month_start = date_trunc('month', CURRENT_TIMESTAMP) - INTERVAL '1 month'
          ), 0) >= 1
        )
        SELECT
          COALESCE((
            SELECT json_agg(
              json_build_object(
                'name', name,
                'orders', orders,
                'firstOrderAt', "firstOrderAt",
                'lastOrderAt', "lastOrderAt"
              ) ORDER BY orders DESC, name ASC
            )
            FROM vip_customers
          ), '[]'::json) AS "vipCustomers",
          COALESCE((
            SELECT json_agg(
              json_build_object(
                'name', name,
                'weeksChecked', "weeksChecked",
                'weeksWithTwoOrMoreOrders', "weeksWithTwoOrMoreOrders",
                'minimumOrdersPerWeek', "minimumOrdersPerWeek",
                'maximumOrdersPerWeek', "maximumOrdersPerWeek",
                'averageOrdersPerWeek', "averageOrdersPerWeek"
              ) ORDER BY "averageOrdersPerWeek" DESC, name ASC
            )
            FROM loyal_customers
          ), '[]'::json) AS "loyalCustomers",
          COALESCE((
            SELECT json_agg(
              json_build_object(
                'name', name,
                'currentMonthOrders', "currentMonthOrders",
                'previousMonthOrders', "previousMonthOrders",
                'currentMonthStart', "currentMonthStart",
                'previousMonthStart', "previousMonthStart"
              ) ORDER BY "currentMonthOrders" DESC, name ASC
            )
            FROM repeat_customers
          ), '[]'::json) AS "repeatCustomers"
      `),
      pool.query("SELECT percentage FROM contributor_commission_settings WHERE id = 1")
    ]);

    const downloadCollectionBreakdownResult = await pool.query(`
      WITH current_collection_downloads AS (
        SELECT COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS name,
          COUNT(*)::int AS value
        FROM downloads d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN orders o ON o.id = d.order_id
        ${downloadFilterSql}
        GROUP BY COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned')
      ),
      previous_collection_downloads AS (
        SELECT COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS name,
          COUNT(*)::int AS value
        FROM downloads d
        LEFT JOIN images i ON i.id = d.image_id
        LEFT JOIN orders o ON o.id = d.order_id
        ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
        GROUP BY COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned')
      )
      SELECT COALESCE(current_collection.name, previous_collection.name) AS name,
        COALESCE(current_collection.value, 0)::int AS value,
        previous_collection.value AS "previousValue"
      FROM current_collection_downloads current_collection
      FULL OUTER JOIN previous_collection_downloads previous_collection USING (name)
      ORDER BY value DESC, name ASC
    `, values);
    const previousDownloadCustomerBreakdownResult = await pool.query(`
      SELECT COALESCE(customer.username, 'Unknown') AS name,
        COUNT(*)::int AS value,
        COUNT(DISTINCT d.order_id)::int AS orders
      FROM downloads d
      LEFT JOIN users customer ON customer.id = d.user_id
      LEFT JOIN orders o ON o.id = d.order_id
      ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
      GROUP BY COALESCE(customer.username, 'Unknown')
      ORDER BY value DESC, name ASC
    `, values);
    const downloadGeographyHierarchyResult = await pool.query(`
      WITH current_location_downloads AS (
        SELECT
          COALESCE(
            NULLIF(BTRIM(d.country), ''),
            NULLIF(BTRIM(o.customer_country), ''),
            NULLIF(BTRIM(customer.country), ''),
            'Unknown'
          ) AS country,
          COALESCE(NULLIF(BTRIM(d.state), ''), NULLIF(BTRIM(o.customer_state), ''), 'Unknown') AS state,
          COALESCE(NULLIF(BTRIM(d.city), ''), NULLIF(BTRIM(o.customer_city), ''), 'Unknown') AS city,
          COUNT(*)::int AS value
        FROM actual_download_events d
        LEFT JOIN orders o ON o.id = d.order_id
        LEFT JOIN users customer ON customer.id = d.user_id
        ${downloadFilterSql}
        GROUP BY 1, 2, 3
      ),
      previous_location_downloads AS (
        SELECT
          COALESCE(
            NULLIF(BTRIM(d.country), ''),
            NULLIF(BTRIM(o.customer_country), ''),
            NULLIF(BTRIM(customer.country), ''),
            'Unknown'
          ) AS country,
          COALESCE(NULLIF(BTRIM(d.state), ''), NULLIF(BTRIM(o.customer_state), ''), 'Unknown') AS state,
          COALESCE(NULLIF(BTRIM(d.city), ''), NULLIF(BTRIM(o.customer_city), ''), 'Unknown') AS city,
          COUNT(*)::int AS value
        FROM actual_download_events d
        LEFT JOIN orders o ON o.id = d.order_id
        LEFT JOIN users customer ON customer.id = d.user_id
        ${hasPreviousDateRange ? previousDownloadFilterSql : "WHERE FALSE"}
        GROUP BY 1, 2, 3
      )
      SELECT
        COALESCE(current_downloads.country, previous_downloads.country) AS country,
        COALESCE(current_downloads.state, previous_downloads.state) AS state,
        COALESCE(current_downloads.city, previous_downloads.city) AS city,
        COALESCE(current_downloads.value, 0)::int AS value,
        previous_downloads.value AS "previousValue"
      FROM current_location_downloads current_downloads
      FULL OUTER JOIN previous_location_downloads previous_downloads
        USING (country, state, city)
      ORDER BY value DESC, country ASC, state ASC, city ASC
    `, values);

    const pricingSettings = pricingSettingsResult.rows[0] || {};
    let customCurrencyRows = pricingSettings.custom_currency_rows || [];
    if (typeof customCurrencyRows === "string") customCurrencyRows = JSON.parse(customCurrencyRows);
    const subscriptionAssetPricesByCurrency = new Map([
      ["INR", Number(pricingSettings.inr_amount || 0)],
      ["USD", Number(pricingSettings.usd_amount || 0)],
      ["EUR", Number(pricingSettings.eur_amount || 0)]
    ]);
    if (Array.isArray(customCurrencyRows)) {
      for (const row of customCurrencyRows) {
        const currency = String(row?.code || row?.currency || "").trim().toUpperCase();
        const amount = Number(row?.amount || 0);
        if (/^[A-Z]{3}$/.test(currency) && Number.isFinite(amount) && !subscriptionAssetPricesByCurrency.has(currency)) {
          subscriptionAssetPricesByCurrency.set(currency, amount);
        }
      }
    }
    const subscriptionPlanCollectionDownloads = subscriptionPlanCollectionDownloadsResult.rows.map((row) => {
      const downloads = Number(row.downloads || 0);
      return {
        ...row,
        downloads,
        estimatedValues: [...subscriptionAssetPricesByCurrency].map(([currency, unitPrice]) => ({
          currency,
          amount: Number((downloads * unitPrice).toFixed(2))
        }))
      };
    });

    const currencyMetricValues = new Map();
    for (const row of currencyBreakdownResult.rows) {
      const code = String(row.name || "").trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code)) {
        currencyMetricValues.set(code, {
          totalRevenue: Number(row.value || 0),
          completedOrders: Number(row.completedOrders || 0),
          netRevenue: Number(row?.netRevenue || 0),
          revenueThisHour: Number(row?.revenueThisHour || 0),
          revenueLast60Minutes: Number(row?.revenueLast60Minutes || 0),
          todaysRevenue: Number(row?.todaysRevenue || 0),
          revenueLast24Hours: Number(row?.revenueLast24Hours || 0),
          yesterdaysRevenue: Number(row?.yesterdaysRevenue || 0),
          weeklyRevenue: Number(row?.weeklyRevenue || 0),
          lastWeekRevenue: Number(row?.lastWeekRevenue || 0),
          monthlyRevenue: Number(row?.monthlyRevenue || 0),
          lastMonthRevenue: Number(row?.lastMonthRevenue || 0),
          currentQuarterRevenue: Number(row?.currentQuarterRevenue || 0),
          lastQuarterRevenue: Number(row?.lastQuarterRevenue || 0),
          yearlyRevenue: Number(row?.yearlyRevenue || 0),
          lastYearRevenue: Number(row?.lastYearRevenue || 0)
        });
      }
    }

    const pricingCurrencyOrder = [];
    const addPricingCurrency = (value) => {
      const code = String(value || "").trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(code) && !pricingCurrencyOrder.includes(code)) {
        pricingCurrencyOrder.push(code);
      }
    };
    ["INR", "USD", "EUR"].forEach(addPricingCurrency);
    if (Array.isArray(customCurrencyRows)) {
      customCurrencyRows.forEach((row) => addPricingCurrency(row?.code || row?.currency));
    }
    const defaultCurrency = String(pricingSettings.default_currency || "").trim().toUpperCase();
    addPricingCurrency(defaultCurrency);
    const configuredCurrencies = new Set(pricingCurrencyOrder);
    pricingCurrencyOrder.forEach((code) => {
      if (!currencyMetricValues.has(code)) {
        currencyMetricValues.set(code, {
          totalRevenue: 0,
          completedOrders: 0,
          netRevenue: 0,
          revenueThisHour: 0,
          revenueLast60Minutes: 0,
          todaysRevenue: 0,
          revenueLast24Hours: 0,
          yesterdaysRevenue: 0,
          weeklyRevenue: 0,
          lastWeekRevenue: 0,
          monthlyRevenue: 0,
          lastMonthRevenue: 0,
          currentQuarterRevenue: 0,
          lastQuarterRevenue: 0,
          yearlyRevenue: 0,
          lastYearRevenue: 0
        });
      }
    });

    const revenueOnlyCurrencyOrder = [...currencyMetricValues.keys()]
      .filter((code) => !configuredCurrencies.has(code));
    const currencyRevenueMetrics = [...pricingCurrencyOrder, ...revenueOnlyCurrencyOrder]
      .map((name) => ({ name, ...currencyMetricValues.get(name) }));
    const subscriptionRunRateValuesByCurrency = new Map(
      subscriptionRunRateByCurrencyResult.rows.map((row) => [
        String(row.name || "").trim().toUpperCase(),
        row
      ])
    );
    const subscriptionRunRateCurrencyOrder = [...pricingCurrencyOrder];
    const subscriptionRunRateByCurrency = subscriptionRunRateCurrencyOrder.map((name) => {
      const values = subscriptionRunRateValuesByCurrency.get(name) || {};
      return {
        name,
        monthlyRecurringRevenue: Number(values.monthlyRecurringRevenue || 0),
        annualRecurringRevenue: Number(values.annualRecurringRevenue || 0),
        selectedRangeMonthlyRecurringRevenue: Number(values.selectedRangeMonthlyRecurringRevenue || 0),
        selectedRangeAnnualRecurringRevenue: Number(values.selectedRangeAnnualRecurringRevenue || 0)
      };
    });
    const currencyBreakdown = currencyRevenueMetrics
      .map(({ name, totalRevenue, completedOrders }) => ({ name, value: totalRevenue, completedOrders }));
    const customerLifetimeValueByCurrency = new Map();
    const customerLifetimeCurrencyOrder = [...pricingCurrencyOrder];
    for (const row of customerLifetimeMetricsResult.rows) {
      const code = String(row.name || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) continue;
      customerLifetimeValueByCurrency.set(code, {
        customerLifetimeValue: Number(row.customerLifetimeValue || 0),
        lifetimeRevenue: Number(row.lifetime_revenue || 0),
        lifetimeOrders: Number(row.lifetime_orders || 0),
        lifetimeUniqueCustomers: Number(row.lifetime_unique_customers || 0),
        averageLifespanYears: Number(row.averageLifespanYears || 0)
      });
      if (!customerLifetimeCurrencyOrder.includes(code)) customerLifetimeCurrencyOrder.push(code);
    }
    const customerLifetimeMetrics = customerLifetimeCurrencyOrder.map((name) => ({
      name,
      ...(customerLifetimeValueByCurrency.get(name) || {
        customerLifetimeValue: 0,
        lifetimeRevenue: 0,
        lifetimeOrders: 0,
        lifetimeUniqueCustomers: 0,
        averageLifespanYears: 0
      })
    }));
    const periodOrderMetricsRow = periodOrderMetricsResult.rows[0] || {};
    const periodOrderMetrics = Object.fromEntries(orderMetricPeriods.map(({ key }) => [
      key,
      {
        totalOrders: Number(periodOrderMetricsRow[`${key}TotalOrders`] || 0),
        completedOrders: Number(periodOrderMetricsRow[`${key}CompletedOrders`] || 0),
        pendingOrders: Number(periodOrderMetricsRow[`${key}PendingOrders`] || 0),
        cancelledOrders: Number(periodOrderMetricsRow[`${key}CancelledOrders`] || 0),
        refundedOrders: Number(periodOrderMetricsRow[`${key}RefundedOrders`] || 0),
        downloads: Number(periodOrderMetricsRow[`${key}Downloads`] || 0)
      }
    ]));
    const periodDateRanges = Object.fromEntries(orderMetricPeriods.map(({ key }) => [
      key,
      {
        startDate: periodOrderMetricsRow[`${key}StartDate`],
        endDate: periodOrderMetricsRow[`${key}EndDate`]
      }
    ]));
    const selectedDateRange = {
      startDate: periodOrderMetricsRow.selectedStartDate,
      endDate: periodOrderMetricsRow.selectedEndDate
    };
    const salesComparison = {
      previousTotalOrders: periodOrderMetricsRow.previousTotalOrders === null
        ? null
        : Number(periodOrderMetricsRow.previousTotalOrders || 0),
      previousNewCustomers: periodOrderMetricsRow.previousNewCustomers === null
        ? null
        : Number(periodOrderMetricsRow.previousNewCustomers || 0),
      previousNewContributors: periodOrderMetricsRow.previousNewContributors === null
        ? null
        : Number(periodOrderMetricsRow.previousNewContributors || 0),
      previousPendingAssets: periodOrderMetricsRow.previousPendingAssets === null
        ? null
        : Number(periodOrderMetricsRow.previousPendingAssets || 0),
      previousFeaturedAssets: periodOrderMetricsRow.previousFeaturedAssets === null
        ? null
        : Number(periodOrderMetricsRow.previousFeaturedAssets || 0),
      previousTrendingAssets: periodOrderMetricsRow.previousTrendingAssets === null
        ? null
        : Number(periodOrderMetricsRow.previousTrendingAssets || 0),
      previousApprovalRate: periodOrderMetricsRow.previousApprovalRate === null
        ? null
        : Number(periodOrderMetricsRow.previousApprovalRate || 0),
      previousRejectionRate: periodOrderMetricsRow.previousRejectionRate === null
        ? null
        : Number(periodOrderMetricsRow.previousRejectionRate || 0),
      previousTopUploadContributorUploads: periodOrderMetricsRow.previousTopUploadContributorUploads === null
        ? null
        : Number(periodOrderMetricsRow.previousTopUploadContributorUploads || 0),
      previousAverageBasketSize: periodOrderMetricsRow.previousAverageBasketSize === null
        ? null
        : Number(periodOrderMetricsRow.previousAverageBasketSize || 0),
      previousRepeatPurchaseRate: periodOrderMetricsRow.previousRepeatPurchaseRate === null
        ? null
        : Number(periodOrderMetricsRow.previousRepeatPurchaseRate || 0),
      previousAverageOrderValueByCurrency: periodOrderMetricsRow.previousAverageOrderValueByCurrency || null,
      previousSubscriptionOrderCount: periodOrderMetricsRow.previousSubscriptionOrderCount === null
        ? null
        : Number(periodOrderMetricsRow.previousSubscriptionOrderCount || 0),
      previousHighestValueOrder: periodOrderMetricsRow.previousHighestValueOrder || null,
      previousLowestValueOrder: periodOrderMetricsRow.previousLowestValueOrder || null,
      previousDateRange: {
        startDate: periodOrderMetricsRow.previousStartDate,
        endDate: periodOrderMetricsRow.previousEndDate
      }
    };
    const subscriptionOrders = subscriptionOrdersResult.rows || [];
    const completedSubscriptionOrders = subscriptionOrders.filter((row) => (
      String(row.subscriptionStatus || "").trim().toLowerCase() === "completed" &&
      /^[0-9]+$/.test(String(row.orderId || "").trim())
    ));

    const csvFormat = String(req.query.format || "").trim().toLowerCase();

    if (csvFormat === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="admin-analytics-${range || "30d"}.csv"`);
      res.send(buildAnalyticsCsv({
        range,
        region,
        segment,
        gateway,
        fromDate,
        toDate,
        summary: summaryResult.rows[0] || {},
        revenueSeries: revenueSeriesResult.rows,
        salesSeries: salesSeriesResult.rows,
        categoryBreakdown: categoryBreakdownResult.rows,
        categoryOrderBreakdown: categoryOrderBreakdownResult.rows,
        categoryCurrencyBreakdown: categoryCurrencyBreakdownResult.rows,
        contributorBreakdown: contributorBreakdownResult.rows,
        uploadContributorBreakdown: uploadContributorBreakdownResult.rows,
        assetBreakdown: assetBreakdownResult.rows,
        collectionOrderBreakdown: collectionOrderBreakdownResult.rows,
        customerBreakdown: customerBreakdownResult.rows,
        customerCurrencyBreakdown: customerCurrencyBreakdownResult.rows,
        geographyBreakdown: geographyBreakdownResult.rows,
        geographyDetails: geographyDetailsResult.rows,
        customerLifetimeMetrics,
        periodOrderMetrics,
        periodDateRanges,
        downloadSeries: downloadSeriesResult.rows,
        downloadBreakdown: downloadBreakdownResult.rows,
        downloadCollectionBreakdown: downloadCollectionBreakdownResult.rows,
        downloadCategoryBreakdown: downloadCategoryBreakdownResult.rows,
        downloadContributorBreakdown: downloadContributorBreakdownResult.rows,
        previousDownloadContributorBreakdown: previousDownloadContributorBreakdownResult.rows,
        downloadCustomerBreakdown: downloadCustomerBreakdownResult.rows,
        previousDownloadCustomerBreakdown: previousDownloadCustomerBreakdownResult.rows,
        downloadGeographyBreakdown: downloadGeographyBreakdownResult.rows,
        downloadGeographyHierarchyBreakdown: downloadGeographyHierarchyResult.rows,
        downloadLicenseBreakdown: downloadLicenseBreakdownResult.rows,
        downloadTypeBreakdown: downloadTypeBreakdownResult.rows,
        currencyBreakdown,
        currencyRevenueMetrics,
        licenseBreakdown: licenseBreakdownResult.rows,
        gatewayBreakdown: gatewayBreakdownResult.rows,
        couponBreakdown: couponBreakdownResult.rows,
        assetViews: assetViewsResult.rows,
        assetLikes: assetLikesResult.rows,
        assetLikesLowest: assetLikesLowestResult.rows,
        assetFavorites: assetFavoritesResult.rows,
        assetShares: assetSharesResult.rows,
        alerts: alertsResult.rows,
      }));
      return;
    }

    res.json({
      summary: summaryResult.rows[0] || {},
      subscriptionMetrics: {
        monthlyRecurringRevenue: Number(subscriptionMetricsResult.rows[0]?.monthlyRecurringRevenue || 0),
        annualRecurringRevenue: Number(subscriptionMetricsResult.rows[0]?.annualRecurringRevenue || 0),
        activeSubscriptions: Number(subscriptionMetricsResult.rows[0]?.activeSubscriptions || 0),
        completedSubscriptions: Number(subscriptionMetricsResult.rows[0]?.completedSubscriptions || 0),
        expiredSubscriptions: Number(subscriptionMetricsResult.rows[0]?.expiredSubscriptions || 0),
        subscriptionCancellations: Number(subscriptionMetricsResult.rows[0]?.subscriptionCancellations || 0)
      },
      subscriptionRunRateByCurrency,
      subscriptionPlanBreakdown: subscriptionPlanBreakdownResult.rows || [],
      subscriptionGeographyDetails: subscriptionGeographyDetailsResult.rows || [],
      subscriptionGeographyOrders: subscriptionGeographyOrdersResult.rows || [],
      subscriptionPlanCollectionDownloads,
      highestValueOrders: highestValueOrdersResult.rows || [],
      subscriptionSoldOrders: completedSubscriptionOrders,
      subscriptionOrders,
      revenueSeries: revenueSeriesResult.rows || [],
      salesSeries: salesSeriesResult.rows || [],
      categoryBreakdown: categoryBreakdownResult.rows || [],
      categoryOrderBreakdown: categoryOrderBreakdownResult.rows || [],
      categoryCurrencyBreakdown: categoryCurrencyBreakdownResult.rows || [],
      contributorBreakdown: contributorBreakdownResult.rows || [],
      uploadContributorBreakdown: uploadContributorBreakdownResult.rows || [],
      uploadHourBreakdown: uploadHourBreakdownResult.rows || [],
      previousUploadHourBreakdown: previousUploadHourBreakdownResult.rows || [],
      contributorPerformanceBreakdown: contributorPerformanceBreakdownResult.rows || [],
      previousContributorPerformanceBreakdown: previousContributorPerformanceBreakdownResult.rows || [],
      approvedAssetContributorBreakdown: approvedAssetContributorBreakdownResult.rows || [],
      contributorCurrencyBreakdown: contributorCurrencyBreakdownResult.rows || [],
      contributorPerformanceCurrencyBreakdown: contributorPerformanceCurrencyBreakdownResult.rows || [],
      contributorCommissionPercentage: Number(contributorCommissionResult.rows[0]?.percentage || 0),
      assetBreakdown: assetBreakdownResult.rows || [],
      approvedSoldAssetBreakdown: approvedSoldAssetBreakdownResult.rows || [],
      assetCurrencyBreakdown: assetCurrencyBreakdownResult.rows || [],
      currencyCollectionBreakdown: currencyCollectionBreakdownResult.rows || [],
      collectionOrderBreakdown: collectionOrderBreakdownResult.rows || [],
      customerBreakdown: customerBreakdownResult.rows || [],
      customerCurrencyBreakdown: customerCurrencyBreakdownResult.rows || [],
      repeatPurchaseBreakdown: repeatPurchaseBreakdownResult.rows || [],
      repeatPurchaseBreakdownComplete: true,
      customerSegmentation: {
        vipCustomers: customerSegmentationResult.rows[0]?.vipCustomers || [],
        loyalCustomers: customerSegmentationResult.rows[0]?.loyalCustomers || [],
        repeatCustomers: customerSegmentationResult.rows[0]?.repeatCustomers || []
      },
      geographyBreakdown: geographyBreakdownResult.rows || [],
      geographyCurrencyBreakdown: geographyCurrencyBreakdownResult.rows || [],
      geographyStateCurrencyBreakdown: geographyStateCurrencyBreakdownResult.rows || [],
      geographyDetails: geographyDetailsResult.rows || [],
      contributorUploadGeography: contributorUploadGeographyResult.rows || [],
      downloadBreakdown: downloadBreakdownResult.rows || [],
      downloadCollectionBreakdown: downloadCollectionBreakdownResult.rows || [],
      currencyBreakdown,
      currencyRevenueMetrics,
      customerLifetimeMetrics,
      periodOrderMetrics,
      periodDateRanges,
      selectedDateRange,
      salesComparison,
      licenseBreakdown: licenseBreakdownResult.rows || [],
      licenseCurrencyBreakdown: licenseCurrencyBreakdownResult.rows || [],
      licenseCollectionBreakdown: licenseCollectionBreakdownResult.rows || [],
      gatewayBreakdown: gatewayBreakdownResult.rows || [],
      gatewayCurrencyBreakdown: gatewayCurrencyBreakdownResult.rows || [],
      couponBreakdown: couponBreakdownResult.rows || [],
      couponCurrencyBreakdown: couponCurrencyBreakdownResult.rows || [],
      downloadSeries: downloadSeriesResult.rows || [],
      downloadCategoryBreakdown: downloadCategoryBreakdownResult.rows || [],
      downloadContributorBreakdown: downloadContributorBreakdownResult.rows || [],
      previousDownloadContributorBreakdown: previousDownloadContributorBreakdownResult.rows || [],
      assetOrderDownloadBreakdown: assetOrderDownloadBreakdownResult.rows || [],
      previousAssetOrderDownloadBreakdown: previousAssetOrderDownloadBreakdownResult.rows || [],
      downloadCustomerBreakdown: downloadCustomerBreakdownResult.rows || [],
      previousDownloadCustomerBreakdown: previousDownloadCustomerBreakdownResult.rows || [],
      downloadGeographyBreakdown: downloadGeographyBreakdownResult.rows || [],
      downloadGeographyHierarchyBreakdown: downloadGeographyHierarchyResult.rows || [],
      downloadLicenseBreakdown: downloadLicenseBreakdownResult.rows || [],
      downloadTypeBreakdown: downloadTypeBreakdownResult.rows || [],
      assetViews: assetViewsResult.rows || [],
      assetLikes: assetLikesResult.rows || [],
      assetLikesLowest: assetLikesLowestResult.rows || [],
      assetFavorites: assetFavoritesResult.rows || [],
      assetShares: assetSharesResult.rows || [],
      alerts: alertsResult.rows || []
    });
  } catch (err) {
    console.error("Failed to load admin analytics dashboard", err);
    res.status(500).json({ error: "Failed to load admin analytics dashboard" });
  }
});

app.get("/dashboard", (req, res) => {

  try {

    const authHeader =
      req.headers["authorization"];

    if (!authHeader) {

      return res.status(401).json(
        "Access denied"
      );

    }

    const token =
      authHeader.split(" ")[1];

    const verified = verifyJwtToken(token);

    res.json({

      message:
        "Welcome to dashboard",

      user: verified,

    });

  } catch (err) {

    console.error(err.message);

    res.status(401).json(
      "Invalid token"
    );

  }

});

/* ----------- THUMBNAIL SERVING ENDPOINT ----------- */

app.get("/api/thumbnail", async (req, res) => {
  return thumbnailAssetHandler(req, res);
});

const thumbnailRegenerationJobs = new Map();

app.get("/api/assets/:id/thumbnail", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const assetId = String(req.params.id || "");
  const numericAssetId = assetThumbnails.parseThumbnailAssetId(assetId);
  if (numericAssetId === null) {
    return res.status(400).json({ error: "Invalid asset ID" });
  }

  try {
    const result = await pool.query(
      `SELECT i.thumbnail_url, i.thumbnail_generated_at, i.status AS asset_status, i.uploaded_by,
              t.status AS thumbnail_status, t.format, t.thumbnail_path, t.generated_at
       FROM images i
       LEFT JOIN asset_thumbnail_metadata t ON t.asset_id = i.id
       WHERE i.id = $1`,
      [numericAssetId]
    );
    const asset = result.rows[0];
    if (!asset) return res.status(404).json({ error: "Asset not found" });

    const isPublicAsset = ["approved", "published", "live"].includes(String(asset.asset_status || "").toLowerCase());
    let verifiedThumbnailToken = null;
    if (!isPublicAsset) {
      let decoded;
      try {
        const authHeader = req.headers.authorization || "";
        const token = authHeader.startsWith("Bearer ")
          ? authHeader.slice(7)
          : String(req.cookies?.authToken || "");
        decoded = verifyJwtToken(token);
        verifiedThumbnailToken = token;
      } catch (error) {
        return res.status(404).json({ error: "Asset not found" });
      }
      if (String(decoded.user) !== String(asset.uploaded_by)) {
        const userResult = await pool.query("SELECT role FROM users WHERE id = $1", [decoded.user]);
        if (userResult.rows[0]?.role !== "admin") {
          return res.status(404).json({ error: "Asset not found" });
        }
      }
    }

    if (shouldProxyRemoteThumbnail()) {
      const version = String(req.query.v || "");
      const currentVersion = asset.generated_at ? new Date(asset.generated_at).toISOString() : "";
      const immutable = Boolean(version && version === currentVersion);
      return proxyRemoteThumbnail({
        req,
        res,
        assetId: numericAssetId,
        authorization: isPublicAsset ? null : `Bearer ${verifiedThumbnailToken}`,
        cacheControl: assetThumbnails.getThumbnailCacheControl(
          isPublicAsset,
          immutable && /^[A-Za-z0-9._:-]+$/.test(version)
        ),
      });
    }

    if (asset.thumbnail_status === "READY" && asset.thumbnail_path) {
      const thumbnailRoot = assetThumbnails.getThumbnailStorageRoot(asset.thumbnail_path);
      let thumbnailPath;
      try {
        thumbnailPath = assetThumbnails.getThumbnailFilePath(
          assetId,
          thumbnailRoot,
          asset.thumbnail_path
        );
      } catch (error) {
        console.error(`Invalid thumbnail path for asset ${assetId}: ${error.message}`);
        return res.status(404).json({ error: "Thumbnail not found" });
      }
      const stats = await fs.promises.lstat(thumbnailPath).catch((error) => {
        if (["ENOENT", "ENOTDIR"].includes(error.code)) return null;
        throw error;
      });
      const validThumbnail = async (filePath, fileStats) => fileStats?.isFile() &&
        !fileStats.isSymbolicLink() &&
        asset.format === "webp" &&
        await assetThumbnails.isThumbnailPathInsideRoot(filePath, thumbnailRoot) &&
        await assetThumbnails.isValidThumbnailFile(filePath);
      const sendThumbnail = async (filePath, fileStats) => {
        const version = String(req.query.v || "");
        const currentVersion = asset.generated_at ? new Date(asset.generated_at).toISOString() : "";
        const immutable = Boolean(version && version === currentVersion);
        if (req.query.watermark === "true") {
          const requestedQuality = Number(req.query.quality ?? 63);
          const quality = Number.isFinite(requestedQuality)
            ? Math.min(100, Math.max(10, requestedQuality))
            : 63;
          const watermarkedPreview = await applyWatermarkToBuffer(
            await fs.promises.readFile(filePath),
            { quality }
          );
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", assetThumbnails.getThumbnailCacheControl(isPublicAsset, false));
          return res.send(watermarkedPreview);
        }
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("Cache-Control", assetThumbnails.getThumbnailCacheControl(
          isPublicAsset,
          immutable && /^[A-Za-z0-9._:-]+$/.test(version)
        ));
        res.setHeader("Last-Modified", fileStats.mtime.toUTCString());
        res.setHeader("ETag", `W/"${fileStats.size.toString(16)}-${Math.trunc(fileStats.mtimeMs).toString(16)}"`);
        return res.sendFile(filePath, { lastModified: true, etag: true, cacheControl: false });
      };

      if (await validThumbnail(thumbnailPath, stats)) {
        return await sendThumbnail(thumbnailPath, stats);
      }

      console.error(`Stored thumbnail is missing or invalid for asset ${assetId}`);
    }

    if (!isPublicAsset) {
      let regeneration = thumbnailRegenerationJobs.get(numericAssetId);
      if (!regeneration) {
        regeneration = assetThumbnails.generateAssetThumbnail(numericAssetId, { force: true });
        thumbnailRegenerationJobs.set(numericAssetId, regeneration);
      }
      try {
        const result = await regeneration;
        const regeneratedPath = result.thumbnailPath;
        const regeneratedRoot = assetThumbnails.getThumbnailStorageRoot();
        const regeneratedStats = await fs.promises.lstat(regeneratedPath);
        if (
          !regeneratedStats.isFile() ||
          regeneratedStats.isSymbolicLink() ||
          !(await assetThumbnails.isThumbnailPathInsideRoot(regeneratedPath, regeneratedRoot)) ||
          !(await assetThumbnails.isValidThumbnailFile(regeneratedPath))
        ) {
          throw new Error("Regenerated thumbnail is missing or invalid");
        }
        res.setHeader("Content-Type", "image/webp");
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("Last-Modified", regeneratedStats.mtime.toUTCString());
        res.setHeader("ETag", `W/"${regeneratedStats.size.toString(16)}-${Math.trunc(regeneratedStats.mtimeMs).toString(16)}"`);
        if (req.query.watermark === "true") {
          const requestedQuality = Number(req.query.quality ?? 63);
          const quality = Number.isFinite(requestedQuality)
            ? Math.min(100, Math.max(10, requestedQuality))
            : 63;
          const watermarkedPreview = await applyWatermarkToBuffer(
            await fs.promises.readFile(regeneratedPath),
            { quality }
          );
          res.setHeader("Content-Type", "image/jpeg");
          return res.send(watermarkedPreview);
        }
        return res.sendFile(regeneratedPath, { lastModified: true, etag: true, cacheControl: false });
      } finally {
        if (thumbnailRegenerationJobs.get(numericAssetId) === regeneration) {
          thumbnailRegenerationJobs.delete(numericAssetId);
        }
      }
    }

    return res.status(404).json({ error: "Thumbnail not generated" });
  } catch (error) {
    console.error(`Failed to serve thumbnail for asset ${assetId}:`, error.message || error);
    return res.status(503).json({ error: "Asset thumbnail is temporarily unavailable" });
  }
});

app.get("/api/assets/:id/video-previews", async (req, res) => {
  const assetId = assetThumbnails.parseThumbnailAssetId(req.params.id);
  if (assetId === null) return res.status(400).json({ error: "Invalid asset ID" });
  res.setHeader("Cache-Control", "private, no-store");

  try {
    const result = await pool.query(
      `SELECT i.id, i.filename, i.status, i.uploaded_by,
              t.status AS thumbnail_status, t.video_preview_metadata
       FROM images i
       LEFT JOIN asset_thumbnail_metadata t ON t.asset_id = i.id
       WHERE i.id = $1`,
      [assetId]
    );
    const asset = result.rows[0];
    if (!asset || !assetThumbnails.VIDEO_EXTENSIONS.has(path.extname(asset.filename || "").toLowerCase())) {
      return res.status(404).json({ error: "Video previews not found" });
    }
    if (!(await authorizeAssetOwnerOrAdmin(req, res, asset))) {
      if (!res.headersSent) return res.status(404).json({ error: "Video previews not found" });
      return undefined;
    }

    const metadata = asset.thumbnail_status === "READY" && asset.video_preview_metadata &&
      typeof asset.video_preview_metadata === "object" && !Array.isArray(asset.video_preview_metadata)
      ? asset.video_preview_metadata
      : {};
    const proxyRemotePreviews = shouldProxyRemoteThumbnail();
    const baseUrl = `/api/assets/${assetId}/video-previews`;
    const frames = [];
    for (const [index, frame] of (Array.isArray(metadata.frames) ? metadata.frames : []).entries()) {
      try {
        const relativePath = assetThumbnails.normalizeThumbnailRelativePath(frame?.path, assetId);
        if (!proxyRemotePreviews) {
          const root = assetThumbnails.getThumbnailStorageRoot(relativePath);
          const filePath = assetThumbnails.getThumbnailFilePath(assetId, root, relativePath);
          const stats = await fs.promises.lstat(filePath);
          if (
            !stats.isFile() ||
            stats.isSymbolicLink() ||
            !(await assetThumbnails.isThumbnailPathInsideRoot(filePath, root))
          ) continue;
        }
        frames.push({
          index: index + 1,
          timestamp: Number(frame.timestamp) || 0,
          width: Number(frame.width) || null,
          height: Number(frame.height) || null,
          url: `${baseUrl}/frame/${index + 1}`,
        });
      } catch (error) {
        if (!["ENOENT", "ENOTDIR"].includes(error.code)) {
          console.error(`Invalid video preview frame metadata for asset ${assetId}: ${error.message}`);
        }
      }
    }

    let optimizedVideo = null;
    try {
      const relativePath = assetThumbnails.normalizeThumbnailRelativePath(
        metadata.optimizedVideo?.path,
        assetId
      );
      let optimizedVideoExists = proxyRemotePreviews;
      if (!proxyRemotePreviews) {
        const root = assetThumbnails.getThumbnailStorageRoot(relativePath);
        const filePath = assetThumbnails.getThumbnailFilePath(assetId, root, relativePath);
        const stats = await fs.promises.lstat(filePath);
        optimizedVideoExists = stats.isFile() &&
          !stats.isSymbolicLink() &&
          await assetThumbnails.isThumbnailPathInsideRoot(filePath, root);
      }
      if (optimizedVideoExists) {
        optimizedVideo = {
          width: Number(metadata.optimizedVideo.width) || null,
          height: Number(metadata.optimizedVideo.height) || null,
          sizeBytes: Number(metadata.optimizedVideo.sizeBytes) || null,
          url: `${baseUrl}/optimized`,
        };
      }
    } catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes(error.code) && metadata.optimizedVideo?.path) {
        console.error(`Invalid optimized video metadata for asset ${assetId}: ${error.message}`);
      }
    }

    return res.json({
      frames,
      optimizedVideo,
      originalVideoUrl: `/api/images/${assetId}?original=true`,
    });
  } catch (error) {
    console.error(`Failed to load video previews for asset ${assetId}:`, error.message || error);
    return res.status(503).json({ error: "Video previews are temporarily unavailable" });
  }
});

async function serveAssetVideoPreview(req, res, variant) {
  const assetId = assetThumbnails.parseThumbnailAssetId(req.params.id);
  if (assetId === null) return res.status(400).json({ error: "Invalid asset ID" });
  try {
    const result = await pool.query(
      `SELECT i.id, i.filename, i.status, i.uploaded_by,
              t.status AS thumbnail_status, t.video_preview_metadata
       FROM images i
       LEFT JOIN asset_thumbnail_metadata t ON t.asset_id = i.id
       WHERE i.id = $1`,
      [assetId]
    );
    const asset = result.rows[0];
    if (!asset || !assetThumbnails.VIDEO_EXTENSIONS.has(path.extname(asset.filename || "").toLowerCase())) {
      return res.status(404).json({ error: "Video preview not found" });
    }
    if (!(await authorizeAssetOwnerOrAdmin(req, res, asset))) {
      if (!res.headersSent) return res.status(404).json({ error: "Video preview not found" });
      return undefined;
    }
    if (asset.thumbnail_status !== "READY") {
      return res.status(404).json({ error: "Video preview not found" });
    }

    const metadata = asset.video_preview_metadata || {};
    const relativePath = variant === "optimized"
      ? metadata.optimizedVideo?.path
      : metadata.frames?.[Number(req.params.index) - 1]?.path;
    if (typeof relativePath !== "string" || !relativePath.trim()) {
      return res.status(404).json({ error: "Video preview not found" });
    }
    const safeRelativePath = assetThumbnails.normalizeThumbnailRelativePath(relativePath, assetId);
    if (shouldProxyRemoteThumbnail()) {
      const remoteAuthorization = req.headers.authorization ||
        (req.cookies?.authToken ? `Bearer ${req.cookies.authToken}` : null);
      return proxyRemoteThumbnail({
        req,
        res,
        assetId,
        authorization: ["approved", "published", "live"].includes(String(asset.status || "").toLowerCase())
          ? null
          : remoteAuthorization,
        cacheControl: ["approved", "published", "live"].includes(String(asset.status || "").toLowerCase())
          ? "public, max-age=300, must-revalidate"
          : "private, no-store",
        remotePath: variant === "optimized"
          ? "/video-previews/optimized"
          : `/video-previews/frame/${Number(req.params.index)}`,
      });
    }

    const root = assetThumbnails.getThumbnailStorageRoot(safeRelativePath);
    const filePath = assetThumbnails.getThumbnailFilePath(assetId, root, safeRelativePath);
    const stats = await fs.promises.lstat(filePath).catch((error) => {
      if (["ENOENT", "ENOTDIR"].includes(error.code)) return null;
      throw error;
    });
    if (
      !stats?.isFile() ||
      stats.isSymbolicLink() ||
      !(await assetThumbnails.isThumbnailPathInsideRoot(filePath, root))
    ) {
      return res.status(404).json({ error: "Video preview not found" });
    }
    const isPublicAsset = ["approved", "published", "live"].includes(String(asset.status || "").toLowerCase());
    res.setHeader("Content-Type", variant === "optimized" ? "video/mp4" : "image/webp");
    res.setHeader("Cache-Control", assetThumbnails.getThumbnailCacheControl(isPublicAsset, false));
    res.setHeader("Last-Modified", stats.mtime.toUTCString());
    res.setHeader("ETag", `W/"${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}"`);
    return res.sendFile(filePath, { lastModified: true, etag: true, cacheControl: false });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      return res.status(404).json({ error: "Video preview not found" });
    }
    console.error(`Failed to serve video preview for asset ${assetId}:`, error.message || error);
    return res.status(503).json({ error: "Video preview is temporarily unavailable" });
  }
}

app.get("/api/assets/:id/video-previews/frame/:index", (req, res) => {
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 1 || index > 6) {
    return res.status(400).json({ error: "Invalid video frame index" });
  }
  return serveAssetVideoPreview(req, res, "frame");
});

app.get("/api/assets/:id/video-previews/optimized", (req, res) => (
  serveAssetVideoPreview(req, res, "optimized")
));

async function handleDeleteAssetVideoPreview(req, res, variant, frameIndex) {
  const assetId = assetThumbnails.parseThumbnailAssetId(req.params.id);
  if (assetId === null) return res.status(400).json({ error: "Invalid asset ID" });

  if (shouldProxyRemoteThumbnail()) {
    return proxyRemoteVideoPreviewDelete({
      req,
      res,
      assetId,
      remotePath: variant === "optimized"
        ? "/video-previews/optimized"
        : `/video-previews/frame/${frameIndex}`,
    });
  }

  try {
    const result = await deleteAssetVideoPreview(assetId, variant, frameIndex, {
      pool,
      assetThumbnails,
    });
    return res.json(result);
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) {
      console.error(`Failed to delete ${variant} preview for asset ${assetId}:`, error);
    }
    return res.status(statusCode).json({ error: error.message || "Video preview deletion failed" });
  }
}

app.delete("/api/assets/:id/video-previews/frame/:index", verifyAdmin, (req, res) => {
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 1 || index > 6) {
    return res.status(400).json({ error: "Invalid video frame index" });
  }
  return handleDeleteAssetVideoPreview(req, res, "frame", index);
});

app.delete("/api/assets/:id/video-previews/optimized", verifyAdmin, (req, res) => (
  handleDeleteAssetVideoPreview(req, res, "optimized", null)
));

/* ---------------- UPLOAD IMAGE ---------------- */

const lockContributorUpload = async (req, res, next) => {
  const contributorId = req.uploadDecoded?.user;
  if (!contributorId) return next();

  try {
    const releaseLock = await assetThumbnails.acquireContributorUploadLock(contributorId);
    if (req.aborted) {
      releaseLock();
      return;
    }
    req.releaseContributorUploadLock = releaseLock;
    next();
  } catch (error) {
    next(error);
  }
};

const authenticateUploadRequest = async (req, res, next) => {
  const authHeader = String(req.headers.authorization || "");
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = tokenMatch?.[1] || req.cookies?.authToken;
  if (!token) return res.status(401).json("Access denied");

  let decoded;
  try {
    decoded = verifyJwtToken(token);
  } catch (_error) {
    return res.status(401).json("Access denied");
  }
  const userId = Number(decoded.user);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(401).json("Access denied");
  }

  try {
    const userResult = await pool.query(
      `SELECT role, status, contributor_cooling_until, username, custom_permissions
       FROM users WHERE id = $1`,
      [userId]
    );
    const user = userResult.rows[0];
    if (!user) return res.status(404).json("User not found");
    if (!["contributor", "admin"].includes(String(user.role || "").toLowerCase())) {
      return res.status(403).json("Only contributors can upload assets.");
    }
    if (
      String(user.role || "").toLowerCase() === "contributor" &&
      String(user.status || "").toLowerCase() === "pending" &&
      user.contributor_cooling_until &&
      new Date(user.contributor_cooling_until) <= new Date()
    ) {
      await pool.query(
        `UPDATE users SET status = 'active', contributor_cooling_until = NULL WHERE id = $1`,
        [userId]
      );
      user.status = "active";
    }
    if (
      String(user.role || "").toLowerCase() === "contributor" &&
      String(user.status || "").toLowerCase() !== "active"
    ) {
      return res.status(403).json("Contributor account is awaiting approval.");
    }
    req.uploadDecoded = decoded;
    req.uploadUser = user;
    return next();
  } catch (error) {
    console.error("Could not authenticate asset upload before staging:", error);
    return res.status(500).json({ error: "Unable to verify upload permissions." });
  }
};

const releaseContributorUploadLock = (req) => {
  const releaseLock = req.releaseContributorUploadLock;
  req.releaseContributorUploadLock = null;
  if (typeof releaseLock === "function") releaseLock();
};

const prepareUploadStaging = async (req, res, next) => {
  const uploadId = crypto.randomUUID();
  const assetRoot = path.resolve(assetThumbnails.getOriginalAssetStorageRoot());
  const stagingRoot = path.join(assetRoot, ".upload-staging");
  req.uploadStagingId = uploadId;
  req.uploadStagingPath = path.join(stagingRoot, uploadId);
  try {
    await fs.promises.mkdir(stagingRoot, { recursive: true });
    const [realAssetRoot, realStagingPath] = await Promise.all([
      fs.promises.realpath(assetRoot),
      fs.promises.realpath(stagingRoot)
    ]);
    const relativeStagingPath = path.relative(realAssetRoot, realStagingPath);
    if (!relativeStagingPath || relativeStagingPath === "." || relativeStagingPath === ".." || relativeStagingPath.startsWith(`..${path.sep}`) || path.isAbsolute(relativeStagingPath)) {
      throw new Error("Upload staging path resolves outside asset storage.");
    }
    await fs.promises.mkdir(req.uploadStagingPath);
    const realUploadPath = await fs.promises.realpath(req.uploadStagingPath);
    const relativeUploadPath = path.relative(realStagingPath, realUploadPath);
    if (relativeUploadPath !== uploadId) {
      throw new Error("Upload staging directory resolves outside its request path.");
    }
    next();
  } catch (error) {
    releaseContributorUploadLock(req);
    next(error);
  }
};

const cleanupUploadStaging = async (req) => {
  if (!req.uploadStagingId || !req.uploadStagingPath) return;
  const stagingRoot = path.resolve(assetThumbnails.getOriginalAssetStorageRoot(), ".upload-staging");
  const stagingPath = path.resolve(req.uploadStagingPath);
  if (path.dirname(stagingPath) !== stagingRoot || path.basename(stagingPath) !== req.uploadStagingId) {
    throw new Error("Refusing to clean an invalid upload staging path.");
  }
  try {
    await fs.promises.rm(stagingPath, { recursive: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    await fs.promises.rmdir(stagingRoot);
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) throw error;
  }
};

const resolveEffectiveUploadLimitBytes = (user) => {
  const systemMaximum = assetThumbnails.MAX_SOURCE_BYTES;
  if (String(user?.role || "").toLowerCase() !== "contributor") return systemMaximum;
  return Math.min(resolveUploadLimitBytes(user.custom_permissions), systemMaximum);
};

const formatUploadLimit = (bytes) => (
  bytes >= 1024 ** 3 && bytes % (1024 ** 3) === 0
    ? `${bytes / (1024 ** 3)} GB`
    : `${Math.round(bytes / (1024 * 1024))} MB`
);

const parseUploadFiles = (req, res, next) => {
  req.uploadLimitBytes = resolveEffectiveUploadLimitBytes(req.uploadUser);
  createUploadMiddleware(req.uploadLimitBytes).fields([
    { name: "image", maxCount: 1 },
    { name: "thumbnail", maxCount: 1 }
  ])(req, res, (error) => {
    if (!error) return next();
    cleanupUploadStaging(req).then(() => {
      releaseContributorUploadLock(req);
      if (!res.headersSent) {
        const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        const isContributor = String(req.uploadUser?.role || "").toLowerCase() === "contributor";
        let message = error.message || "Invalid multipart upload.";
        if (error.code === "LIMIT_FILE_SIZE") {
          message = isContributor
            ? `Uploaded file exceeds your ${formatUploadLimit(req.uploadLimitBytes)} upload limit.`
            : `Uploaded file exceeds the ${formatUploadLimit(req.uploadLimitBytes)} system maximum.`;
        }
        res.status(status).json({ error: message });
      }
    }).catch((cleanupError) => {
      releaseContributorUploadLock(req);
      console.error("Failed to clean rejected upload staging directory:", cleanupError);
      if (!res.headersSent) {
        res.status(500).json({ error: "Upload staging cleanup failed." });
      }
    });
  });
};

const verifyRemoteUploadUser = (req) => {
  const authHeader = String(req.headers.authorization || "");
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    const error = new Error("Access denied");
    error.statusCode = 401;
    throw error;
  }
  let decoded;
  try {
    decoded = verifyJwtToken(tokenMatch[1]);
  } catch (_error) {
    const error = new Error("Access denied");
    error.statusCode = 401;
    throw error;
  }
  const userId = Number(decoded.user);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    const error = new Error("Access denied");
    error.statusCode = 401;
    throw error;
  }
  return userId;
};
const shouldProxyChunkedUpload = () => (
  shouldProxyRemoteAssetUpload() && !assetStorageConnections.get().assetRoot
);
const remoteChunkedUploadProxy = createRemoteChunkedUploadProxy({
  verifyUser: verifyRemoteUploadUser,
  getAuthorization: assetThumbnails.getRemoteAssetAuthorization,
  shouldProxy: shouldProxyChunkedUpload,
});

app.post(
  "/upload",
  createRemoteAssetUploadProxy({
    verifyUser: verifyRemoteUploadUser,
    getAuthorization: assetThumbnails.getRemoteAssetAuthorization,
    shouldProxy: shouldProxyChunkedUpload,
  })
);

const finalizeUploadedAsset = async (req, res) => {
    let finalizedFilePath = null;
    let finalizedAssetId = null;
    let uploadRequestId = null;
    let uploadLockKey = null;
    let authenticatedUserId = null;
    let uploadOperationClient = null;
    let uploadOperationLockAcquired = false;
    let createdNewUploadRecord = false;
    let conflictingPlaceholderRemoved = false;
    let stagedOptionalPreviewPath = null;
    let isPreSubmissionUpload = false;
    let clientDisconnected = false;
    res.once("close", () => {
      if (!res.writableFinished) {
        clientDisconnected = true;
      }
    });
    const assertUploadConnected = () => {
      if (req.aborted || clientDisconnected) {
        const error = new Error("Upload was cancelled before finalization.");
        error.code = "UPLOAD_CANCELLED";
        throw error;
      }
    };
    const respondAfterStagingCleanup = async (status, body) => {
      try {
        await cleanupUploadStaging(req);
      } catch (error) {
        console.error("Failed to clean rejected upload staging directory:", error);
        return res.status(500).json({ error: "Upload staging cleanup failed." });
      }
      return res.status(status).json(body);
    };
    try {
      const decoded = req.uploadDecoded;
      const user = req.uploadUser;
      const originalFile = req.files && req.files.image ? req.files.image[0] : null;
      const optionalThumbnailFile = req.files && req.files.thumbnail ? req.files.thumbnail[0] : null;
      const {
        title,
        category,
        collection,
        keywords,
        description,
        type,
        uploadLatitude,
        uploadLongitude
      } = req.body;
      isPreSubmissionUpload = String(req.body.preSubmission || "").toLowerCase() === "true";

      if (!originalFile) {
        return await respondAfterStagingCleanup(400, "No image uploaded");
      }

      if (!isPreSubmissionUpload && isThumbnailRequiredForCollection(collection) && !optionalThumbnailFile) {
        return await respondAfterStagingCleanup(400, {
          error: "A thumbnail is required for the Templates collection.",
        });
      }

      const automaticCollection = getAutomaticAssetCollection(originalFile.originalname);
      const requiredMetadataPresent = [title, description, category, keywords, type]
        .every((value) => String(value || "").trim());
      if (!isPreSubmissionUpload && (!requiredMetadataPresent || (!collection && !automaticCollection))) {
        return await respondAfterStagingCleanup(400, "All fields are required");
      }

      if (
        String(user.role || "").toLowerCase() === "contributor" &&
        Number(originalFile.size) > resolveEffectiveUploadLimitBytes(user)
      ) {
        return await respondAfterStagingCleanup(413, {
          error: `Uploaded file exceeds your ${formatUploadLimit(resolveEffectiveUploadLimitBytes(user))} upload limit.`,
        });
      }
      if (isPreSubmissionUpload && String(user.role || "").toLowerCase() !== "contributor") {
        return await respondAfterStagingCleanup(403, "Only contributors can create pre-submission uploads.");
      }

      const uploaded_by = decoded.user;
      authenticatedUserId = uploaded_by;
      try {
        uploadRequestId = normalizeUploadRequestId(req.headers["idempotency-key"] || crypto.randomUUID());
      } catch (error) {
        error.statusCode = 400;
        throw error;
      }
      req.headers["idempotency-key"] = uploadRequestId;
      uploadLockKey = `${uploaded_by}:${uploadRequestId}`;
      assertUploadConnected();
      uploadOperationClient = await pool.connect();
      await uploadOperationClient.query(
        "SELECT pg_advisory_lock(hashtext($1))",
        [uploadLockKey]
      );
      uploadOperationLockAcquired = true;

      const assetRoot = path.resolve(assetThumbnails.getOriginalAssetStorageRoot());
      const acceptedAt = new Date();
      let username;
      let originalFilename;
      let finalUploadFilename;
      let uploadDateParts;
      try {
        username = sanitizeUploadUsername(user.username);
        originalFilename = sanitizeOriginalUploadFilename(originalFile.originalname || originalFile.filename);
      } catch (_error) {
        return await respondAfterStagingCleanup(400, { error: "Invalid contributor or upload filename." });
      }
      try {
        uploadDateParts = getUploadDateParts(acceptedAt, getAssetUploadTimeZone());
        finalUploadFilename = createFinalUploadFilename(username, originalFilename, uploadDateParts);
      } catch (error) {
        if (error.message.includes("filesystem filename limit")) {
          return await respondAfterStagingCleanup(400, { error: "Upload filename exceeds the filesystem filename limit." });
        }
        console.error("Could not determine the SERVER upload date/timezone:", error.message);
        return await respondAfterStagingCleanup(500, { error: "SERVER upload naming configuration is unavailable." });
      }
      const year = uploadDateParts.year;
      const month = uploadDateParts.month;
      const stagedUpload = await hashStagedUpload(assetRoot, originalFile.path);
      if (stagedUpload.witness.size <= 0 || stagedUpload.witness.size !== Number(originalFile.size)) {
        return await respondAfterStagingCleanup(400, { error: "Uploaded file size validation failed." });
      }
      const extension = path.extname(originalFilename).replace(/^\./, "").toLowerCase();
      if (!extension) {
        return await respondAfterStagingCleanup(400, { error: "Uploaded filename must include a supported file extension." });
      }
      const assetTitle = String(title || path.basename(originalFilename, path.extname(originalFilename))).trim();
      const assetCategory = String(category || "").trim();
      const assetCollection = resolveAssetCollection(originalFilename, collection);
      const assetKeywords = String(keywords || "").trim();
      const assetDescription = String(description || "").trim();
      const assetType = String(type || "").trim();
      const initialAssetStatus = "upload_processing";
      const uploadTargetStatus = isPreSubmissionUpload ? "not_submitted" : "pending";
      const requestHash = crypto.createHash("sha256").update(JSON.stringify({
        contentSha256: stagedUpload.sha256,
        originalFilename,
        title: assetTitle,
        category: assetCategory,
        collection: assetCollection,
        keywords: assetKeywords,
        description: assetDescription,
        type: assetType,
        targetStatus: uploadTargetStatus,
      })).digest("hex");

      let newImage;
      let storedFilename;
      let finalFilePath;
      let verifiedFile;
      let isReplay = false;
      const persistUnstableUploadIdentity = async () => {
        const result = await pool.query(
          `UPDATE images
           SET upload_file_device = NULL, upload_file_inode = NULL
           WHERE id = $1 AND uploaded_by = $2 AND upload_request_id = $3
             AND upload_content_sha256 = $4 AND upload_request_hash = $5`,
          [finalizedAssetId, uploaded_by, uploadRequestId, stagedUpload.sha256, requestHash]
        );
        if (result.rowCount !== 1) {
          const error = new Error("Could not update the upload's filesystem identity.");
          error.code = "UPLOAD_IDENTITY_UPDATE_FAILED";
          error.statusCode = 409;
          throw error;
        }
        if (newImage) {
          newImage.upload_file_device = null;
          newImage.upload_file_inode = null;
        }
        if (existingImage) {
          existingImage.upload_file_device = null;
          existingImage.upload_file_inode = null;
        }
      };
      const existingResult = await pool.query(
        `SELECT * FROM images WHERE uploaded_by = $1 AND upload_request_id = $2`,
        [uploaded_by, uploadRequestId]
      );
      let existingImage = existingResult.rows[0] || null;
      if (existingImage) {
        if (
          existingImage.upload_content_sha256 !== stagedUpload.sha256 ||
          existingImage.upload_request_hash !== requestHash
        ) {
          return await respondAfterStagingCleanup(409, {
            error: "This upload request ID was already used for different content or metadata.",
            upload_request_id: uploadRequestId,
          });
        }
        storedFilename = assetThumbnails.normalizeStoredFilename(existingImage.filename);
        const target = await ensureSafeParent(assetRoot, storedFilename, true);
        if (!target) throw new Error("Could not safely resolve the saved upload path.");
        finalFilePath = target.resolvedPath;
        finalizedAssetId = existingImage.id;
        const persistedWitness = {
          device: existingImage.upload_file_device,
          inode: existingImage.upload_file_inode,
          size: Number(existingImage.file_size),
          sha256: existingImage.upload_content_sha256,
        };
        let savedUpload = null;
        try {
          savedUpload = await inspectExistingUpload(assetRoot, storedFilename, persistedWitness);
        } catch (error) {
          error.statusCode = 409;
          error.message = `Existing upload cannot be safely verified: ${error.message}`;
          throw error;
        }
        if (savedUpload) {
          verifiedFile = savedUpload;
          await fs.promises.unlink(originalFile.path);
        } else {
          const updatedWitness = {
            ...stagedUpload.witness,
            sha256: stagedUpload.sha256,
          };
          await pool.query(
            `UPDATE images
             SET upload_file_device = $1, upload_file_inode = $2, upload_error = NULL
             WHERE id = $3 AND uploaded_by = $4 AND upload_request_id = $5
               AND upload_content_sha256 = $6 AND upload_request_hash = $7`,
            [
              updatedWitness.device,
              updatedWitness.inode,
              existingImage.id,
              uploaded_by,
              uploadRequestId,
              stagedUpload.sha256,
              requestHash,
            ]
          );
          savedUpload = await publishStagedUpload(
            assetRoot,
            originalFile.path,
            storedFilename,
            updatedWitness,
            persistUnstableUploadIdentity
          );
          verifiedFile = savedUpload;
          existingImage.upload_file_device = updatedWitness.device;
          existingImage.upload_file_inode = updatedWitness.inode;
          existingImage.upload_error = null;
        }
        if (!savedUpload) throw new Error("Retry did not produce a verifiable saved original.");
        newImage = existingImage;
        isReplay = true;
      } else {
        const finalDirectoryRelative = [username, year, month, "Pending"].join("/");
        const target = await ensureSafeParent(assetRoot, `${finalDirectoryRelative}/${finalUploadFilename}`, true);
        if (!target) throw new Error("Could not safely prepare the contributor storage path.");
        storedFilename = `${finalDirectoryRelative}/${finalUploadFilename}`;
        finalFilePath = target.resolvedPath;
        const isContributorUpload = String(user.role || "").toLowerCase() === "contributor";
        const uploadLocation = isContributorUpload
          ? resolveUploadLocation({
            browserLocation: { latitude: uploadLatitude, longitude: uploadLongitude },
            ipAddress: getClientIp(req)
          })
          : {
            country: null,
            state: null,
            city: null,
            latitude: null,
            longitude: null,
            source: null
          };
        if (isContributorUpload && uploadLocation.source === "unknown") {
          console.warn("Could not resolve a location for a contributor upload; saving it without geographic details.");
        }
        const insert = await pool.query(
          `
          INSERT INTO images
          (
            title, filename, category, collection, keywords, description, type,
            file_size, extension, mime_type, original_filename, uploaded_by,
            created_at, downloads, views, likes, status, thumbnail_url,
            thumbnail_status, thumbnail_generated_at, upload_request_id,
            upload_content_sha256, upload_request_hash, upload_file_device,
            upload_file_inode, upload_target_status, upload_error,
            upload_location_country, upload_location_state, upload_location_city,
            upload_location_source, upload_location_latitude, upload_location_longitude
          )
          VALUES
          (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            NOW(), 0, 0, 0, $13, NULL, 'pending', NULL, $14,
            $15, $16, $17, $18, $19, NULL, $20, $21, $22, $23, $24, $25
          )
          RETURNING *
          `,
          [
            assetTitle,
            storedFilename,
            assetCategory,
            assetCollection,
            assetKeywords,
            assetDescription,
            assetType,
            stagedUpload.witness.size,
            extension,
            originalFile.mimetype || null,
            originalFilename,
            uploaded_by,
            initialAssetStatus,
            uploadRequestId,
            stagedUpload.sha256,
            requestHash,
            stagedUpload.witness.device,
            stagedUpload.witness.inode,
            uploadTargetStatus,
            uploadLocation.country,
            uploadLocation.state,
            uploadLocation.city,
            uploadLocation.source,
            uploadLocation.latitude,
            uploadLocation.longitude,
          ]
        );
        newImage = insert.rows[0];
        if (!newImage?.id) throw new Error("Could not persist the upload recovery record.");
        finalizedAssetId = newImage.id;
        createdNewUploadRecord = true;
        assertUploadConnected();
        verifiedFile = await publishStagedUpload(
          assetRoot,
          originalFile.path,
          storedFilename,
          { ...stagedUpload.witness, sha256: stagedUpload.sha256 },
          persistUnstableUploadIdentity
        );
        isReplay = false;
      }
      finalizedFilePath = finalFilePath;
      if (!verifiedFile) throw new Error("Saved original file is missing after upload finalization.");

      const thumbnailStatus = String(newImage.thumbnail_status || "pending").toLowerCase();
      const thumbnailWasReady = ["READY", "COMPLETED"].includes(thumbnailStatus.toUpperCase());
      let thumbnailStatusForResponse = thumbnailWasReady ? "READY" : thumbnailStatus.toUpperCase();
      let thumbnailErrorForResponse = newImage.thumbnail_error || null;

      if (!isReplay && optionalThumbnailFile?.path) {
        try {
          stagedOptionalPreviewPath = await assetThumbnails.stageOptionalThumbnail(optionalThumbnailFile.path);
        } catch (error) {
          console.error(`Failed to stage optional thumbnail input for asset ${newImage.id}: ${error.message}`);
        }
        await fs.promises.unlink(optionalThumbnailFile.path).catch((error) => {
          if (error.code !== "ENOENT") {
            console.error("Failed to remove uploaded legacy thumbnail input:", error.message || error);
          }
        });
      }

      let queueThumbnail = !thumbnailWasReady;
      if (thumbnailWasReady && newImage.status === "upload_processing") {
        const promotion = await pool.query(
          `UPDATE images
           SET status = COALESCE(NULLIF(upload_target_status, ''), 'not_submitted'),
               upload_target_status = NULL,
               upload_error = NULL
           WHERE id = $1
             AND status = 'upload_processing'
             AND EXISTS (
               SELECT 1 FROM asset_thumbnail_metadata
               WHERE asset_id = $1 AND status = 'READY' AND thumbnail_path IS NOT NULL
             )`,
          [newImage.id]
        );
        if (promotion.rowCount > 0) {
          newImage.status = newImage.upload_target_status || "not_submitted";
          newImage.upload_target_status = null;
        } else {
          queueThumbnail = true;
        }
      }
      if (newImage.status !== "upload_processing" && thumbnailWasReady) queueThumbnail = false;
      if (queueThumbnail) {
        await pool.query(
          `UPDATE images SET thumbnail_status = 'PROCESSING', thumbnail_error = NULL WHERE id = $1`,
          [newImage.id]
        );
        try {
          await thumbnailQueue.queueAssetThumbnailJob(
            newImage.id,
            uploaded_by,
            { previewPath: stagedOptionalPreviewPath }
          );
          thumbnailStatusForResponse = "PROCESSING";
          thumbnailErrorForResponse = null;
        } catch (err) {
          console.error(`Failed to queue thumbnail processing for asset ${newImage.id}:`, err);
          await assetThumbnails.removeStagedOptionalThumbnail(stagedOptionalPreviewPath).catch((cleanupError) => {
            console.error(`Failed to remove staged thumbnail input for asset ${newImage.id}: ${cleanupError.message}`);
          });
          try {
            await assetThumbnails.recordThumbnailQueueFailure(newImage.id, err);
            thumbnailStatusForResponse = "FAILED";
            thumbnailErrorForResponse = String(err.message || err);
          } catch (recordError) {
            console.error(`Failed to record thumbnail queue error for asset ${newImage.id}:`, recordError);
            thumbnailStatusForResponse = "PROCESSING";
            thumbnailErrorForResponse = "Thumbnail queueing has not yet been confirmed.";
          }
        }
      }

      let eventWarning = null;
      try {
        await recordBusinessEvent(pool, "ASSET_UPLOADED", {
          userId: decoded.user,
          userRole: user.role,
          assetId: newImage.id,
          assetTitle,
          actorId: decoded.user,
          description: isPreSubmissionUpload
            ? `Pre-submission asset uploaded: ${assetTitle}`
            : `Asset uploaded: ${assetTitle}`,
          metadata: { filename: storedFilename, thumbnailStatus: thumbnailStatusForResponse }
        });
      } catch (eventError) {
        eventWarning = "Asset saved, but its activity event could not be recorded.";
        console.error(`Could not record upload activity for asset ${newImage.id}:`, eventError);
      }
      const finalVerification = await inspectExistingUpload(assetRoot, storedFilename, {
        device: newImage.upload_file_device,
        inode: newImage.upload_file_inode,
        size: Number(newImage.file_size),
        sha256: newImage.upload_content_sha256,
      });
      if (!finalVerification) throw new Error("Finalized original is missing after upload completion.");
      if (String(user.role || "").toLowerCase() === "contributor") {
        await pool.query(
          `INSERT INTO contributor_asset_upload_history (
             asset_id, contributor_id, created_at, upload_location_country,
             upload_location_state, upload_location_city,
             upload_location_latitude, upload_location_longitude
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (asset_id) DO NOTHING`,
          [
            newImage.id,
            decoded.user,
            newImage.created_at || new Date(),
            String(newImage.upload_location_country || "").trim() || "Unknown",
            newImage.upload_location_state || null,
            newImage.upload_location_city || null,
            newImage.upload_location_latitude ?? null,
            newImage.upload_location_longitude ?? null
          ]
        );
      }
      const finalStats = finalVerification.stats;
      await cleanupUploadStaging(req);
      res.json({
        ...newImage,
        thumbnail_status: thumbnailStatusForResponse,
        upload_complete: true,
        finalized: true,
        file_size: finalStats.size,
        upload_request_id: uploadRequestId,
        idempotent_replay: isReplay,
        asset_status: newImage.status,
        thumbnail_processing_status: thumbnailStatusForResponse,
        thumbnail_error: thumbnailErrorForResponse,
        ...(eventWarning ? { warning: eventWarning } : {}),
      });

    } catch (err) {
      console.error("UPLOAD ERROR:", err);
      let cleanupError = null;
      if (stagedOptionalPreviewPath) {
        try {
          await assetThumbnails.removeStagedOptionalThumbnail(stagedOptionalPreviewPath);
        } catch (error) {
          cleanupError = error;
          console.error("Failed to remove staged thumbnail input after upload failure:", error);
        }
      }
      if (
        createdNewUploadRecord &&
        finalizedAssetId &&
        !finalizedFilePath &&
        err.code === "UPLOAD_DESTINATION_COLLISION"
      ) {
        try {
          await pool.query(
            `DELETE FROM images WHERE id = $1 AND uploaded_by = $2 AND upload_request_id = $3`,
            [finalizedAssetId, authenticatedUserId, uploadRequestId]
          );
          conflictingPlaceholderRemoved = true;
        } catch (error) {
          cleanupError = error;
          console.error(`Could not clear conflicting upload recovery record ${finalizedAssetId}:`, error);
        }
      }
      if (finalizedAssetId && authenticatedUserId && uploadRequestId && !conflictingPlaceholderRemoved) {
        try {
          await pool.query(
            `UPDATE images SET upload_error = $1
             WHERE id = $2 AND uploaded_by = $3 AND upload_request_id = $4`,
            [String(err.message || err).slice(0, 4000), finalizedAssetId, authenticatedUserId, uploadRequestId]
          );
        } catch (error) {
          console.error(`Could not persist upload recovery detail for asset ${finalizedAssetId}:`, error);
        }
      }
      try {
        await cleanupUploadStaging(req);
      } catch (error) {
        cleanupError = cleanupError || error;
        console.error("Failed to remove upload staging directory after failure:", error);
      }
      if (!res.headersSent) {
        res.status(err.statusCode || (err.code === "UPLOAD_CANCELLED" ? 499 : 500)).json({
          error: err.message,
          ...(uploadRequestId
            ? {
                upload_request_id: uploadRequestId,
                retryable: ![
                  "UPLOAD_DESTINATION_COLLISION",
                  "UPLOAD_IDENTITY_MISMATCH",
                  "UPLOAD_CONTENT_MISMATCH",
                  "UPLOAD_STAGING_MISMATCH",
                ].includes(err.code),
                ...([
                  "UPLOAD_DESTINATION_COLLISION",
                  "UPLOAD_IDENTITY_MISMATCH",
                  "UPLOAD_CONTENT_MISMATCH",
                  "UPLOAD_STAGING_MISMATCH",
                ].includes(err.code) ? { recovery_required: true } : {}),
              }
            : {}),
          ...(finalizedAssetId ? { asset_id: finalizedAssetId } : {}),
          ...(cleanupError ? { cleanupError: "Upload cleanup could not be completed." } : {})
        });
      }
    } finally {
      try {
        try {
          await cleanupUploadStaging(req);
        } catch (cleanupError) {
          console.error("Failed to remove upload staging directory:", cleanupError);
          if (!res.headersSent) {
            res.status(500).json({ error: "Upload staging cleanup failed." });
          }
        }
      } finally {
        await releaseUploadLocks({
          client: uploadOperationClient,
          advisoryLockAcquired: uploadOperationLockAcquired,
          lockKey: uploadLockKey,
          requestId: uploadRequestId,
          releaseContributorLock: () => releaseContributorUploadLock(req),
        });
      }
    }
};

app.post(
  "/upload",
  authenticateUploadRequest,
  lockContributorUpload,
  prepareUploadStaging,
  parseUploadFiles,
  finalizeUploadedAsset
);

const parseChunkUploadBody = express.raw({
  type: "application/octet-stream",
  limit: CHUNK_UPLOAD_SIZE_BYTES
});

app.post(
  "/upload/chunked/init",
  remoteChunkedUploadProxy,
  authenticateUploadRequest,
  async (req, res) => {
  try {
    const user = req.uploadUser;
    const fieldName = req.body?.fieldname || "image";
    const preSubmission = req.body?.preSubmission === true || req.body?.preSubmission === "true";
    const filename = String(req.body?.filename || "");
    const mimeType = String(req.body?.mime_type || "").slice(0, 255);
    const fileSize = Number(req.body?.file_size);
    const parentUploadId = req.body?.parent_upload_id || null;
    const allowedFormFields = [
      "title",
      "category",
      "collection",
      "keywords",
      "description",
      "type",
      "uploadLatitude",
      "uploadLongitude"
    ];
    const formFields = {};
    if (
      req.body?.form_fields !== undefined &&
      (!req.body.form_fields || typeof req.body.form_fields !== "object" || Array.isArray(req.body.form_fields))
    ) {
      return res.status(400).json({ error: "Invalid upload metadata." });
    }
    for (const field of allowedFormFields) {
      const value = req.body?.form_fields?.[field];
      if (value !== undefined && typeof value !== "string") {
        return res.status(400).json({ error: `Invalid upload metadata field: ${field}.` });
      }
      if (value !== undefined) formFields[field] = value;
    }
    if (
      !filename ||
      filename.length > 512 ||
      !["image", "thumbnail"].includes(fieldName) ||
      !isAllowedAssetUploadFile({ fieldname: fieldName, originalname: filename, mimetype: mimeType })
    ) {
      return res.status(400).json({ error: "Unsupported upload filename or file type." });
    }
    if (preSubmission && String(user.role || "").toLowerCase() !== "contributor") {
      return res.status(403).json({ error: "Only contributors can create pre-submission uploads." });
    }
    if (fieldName === "thumbnail") {
      if (preSubmission || Object.keys(formFields).length > 0) {
        return res.status(400).json({ error: "Thumbnail uploads cannot include asset metadata." });
      }
      const { session: parentSession } = await readSession(
        assetThumbnails.getOriginalAssetStorageRoot(),
        parentUploadId,
        req.uploadDecoded.user
      );
      if (parentSession.fieldName !== "image" || parentSession.preSubmission) {
        return res.status(400).json({ error: "A thumbnail must be attached to an image upload session." });
      }
    } else if (parentUploadId) {
      return res.status(400).json({ error: "Image upload sessions cannot have a parent session." });
    }
    let uploadRequestId;
    try {
      uploadRequestId = normalizeUploadRequestId(req.headers["idempotency-key"]);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    await cleanupExpiredChunkUploads(assetThumbnails.getOriginalAssetStorageRoot());
    const initialized = await initializeChunkUpload({
      assetRoot: assetThumbnails.getOriginalAssetStorageRoot(),
      userId: req.uploadDecoded.user,
      uploadRequestId,
      filename,
      mimeType,
      fileSize,
      fieldName,
      formFields,
      preSubmission,
      parentUploadId,
      maxFileSize: resolveEffectiveUploadLimitBytes(user),
    });
    return res.status(201).json({
      upload_id: initialized.session.uploadId,
      upload_request_id: initialized.session.uploadRequestId,
      file_size: initialized.session.fileSize,
      chunk_size: initialized.session.chunkSize,
      total_chunks: initialized.session.totalChunks,
      received_chunks: initialized.receivedChunks,
    });
  } catch (error) {
    console.error("Could not initialize chunked upload:", error);
    return res.status(error.statusCode || 500).json({ error: error.message || "Could not initialize chunked upload." });
  }
  }
);

app.put(
  "/upload/chunked/:uploadId/parts/:chunkIndex",
  remoteChunkedUploadProxy,
  authenticateUploadRequest,
  (req, res, next) => parseChunkUploadBody(req, res, (error) => {
    if (!error) return next();
    const status = error.type === "entity.too.large" ? 413 : 400;
    return res.status(status).json({
      error: status === 413 ? "Upload chunk exceeds the maximum allowed chunk size." : "Invalid upload chunk body.",
    });
  }),
  async (req, res) => {
    try {
      const { session } = await readSession(
        assetThumbnails.getOriginalAssetStorageRoot(),
        req.params.uploadId,
        req.uploadDecoded.user
      );
      if (session.fileSize > resolveEffectiveUploadLimitBytes(req.uploadUser)) {
        return res.status(413).json({
          error: `Uploaded file exceeds your ${formatUploadLimit(resolveEffectiveUploadLimitBytes(req.uploadUser))} upload limit.`,
        });
      }
      const chunkIndex = Number(req.params.chunkIndex);
      const result = await saveUploadChunk({
        assetRoot: assetThumbnails.getOriginalAssetStorageRoot(),
        uploadId: req.params.uploadId,
        userId: req.uploadDecoded.user,
        chunkIndex,
        contents: req.body,
      });
      return res.json(result);
    } catch (error) {
      if (error.statusCode >= 500) console.error("Could not save upload chunk:", error);
      return res.status(error.statusCode || 500).json({ error: error.message || "Could not save upload chunk." });
    }
  }
);

app.post(
  "/upload/chunked/:uploadId/complete",
  remoteChunkedUploadProxy,
  authenticateUploadRequest,
  lockContributorUpload,
  async (req, res) => {
    let responseFinished;
    try {
      const assetRoot = assetThumbnails.getOriginalAssetStorageRoot();
      const { session } = await readSession(
        assetRoot,
        req.params.uploadId,
        req.uploadDecoded.user
      );
      if (session.fieldName !== "image") {
        const error = new Error("Only an image upload session can be finalized.");
        error.statusCode = 400;
        throw error;
      }
      if (session.preSubmission && String(req.uploadUser.role || "").toLowerCase() !== "contributor") {
        const error = new Error("Only contributors can create pre-submission uploads.");
        error.statusCode = 403;
        throw error;
      }
      const uploadRequestId = normalizeUploadRequestId(req.headers["idempotency-key"]);
      if (uploadRequestId !== session.uploadRequestId) {
        const error = new Error("Upload request ID does not match the chunked upload session.");
        error.statusCode = 409;
        throw error;
      }
      if (session.fileSize > resolveEffectiveUploadLimitBytes(req.uploadUser)) {
        const error = new Error(
          `Uploaded file exceeds your ${formatUploadLimit(resolveEffectiveUploadLimitBytes(req.uploadUser))} upload limit.`
        );
        error.statusCode = 413;
        throw error;
      }
      let thumbnailSession = null;
      const thumbnailUploadId = req.body?.thumbnail_upload_id;
      if (thumbnailUploadId) {
        if (session.preSubmission) {
          const error = new Error("Pre-submission uploads cannot include an optional thumbnail.");
          error.statusCode = 400;
          throw error;
        }
        const thumbnailResult = await readSession(
          assetRoot,
          thumbnailUploadId,
          req.uploadDecoded.user
        );
        thumbnailSession = thumbnailResult.session;
        if (
          thumbnailSession.fieldName !== "thumbnail" ||
          thumbnailSession.parentUploadId !== session.uploadId ||
          thumbnailSession.preSubmission
        ) {
          const error = new Error("Thumbnail upload session does not match this image upload.");
          error.statusCode = 409;
          throw error;
        }
        if (thumbnailSession.fileSize > resolveEffectiveUploadLimitBytes(req.uploadUser)) {
          const error = new Error(
            `Uploaded thumbnail exceeds your ${formatUploadLimit(resolveEffectiveUploadLimitBytes(req.uploadUser))} upload limit.`
          );
          error.statusCode = 413;
          throw error;
        }
      }

      await new Promise((resolve, reject) => {
        prepareUploadStaging(req, res, (error) => error ? reject(error) : resolve());
      });
      const assembledPath = path.join(req.uploadStagingPath, `assembled-${crypto.randomUUID()}`);
      const assembled = await assembleChunkedUpload({
        assetRoot,
        uploadId: req.params.uploadId,
        userId: req.uploadDecoded.user,
        destinationPath: assembledPath,
      });
      const assembledThumbnailPath = thumbnailSession
        ? path.join(req.uploadStagingPath, `assembled-thumbnail-${crypto.randomUUID()}`)
        : null;
      const assembledThumbnail = thumbnailSession
        ? await assembleChunkedUpload({
            assetRoot,
            uploadId: thumbnailUploadId,
            userId: req.uploadDecoded.user,
            destinationPath: assembledThumbnailPath,
          })
        : null;
      req.headers["idempotency-key"] = uploadRequestId;
      req.body = {
        ...session.formFields,
        preSubmission: session.preSubmission ? "true" : "",
      };
      req.files = {
        image: [{
          fieldname: "image",
          originalname: session.filename,
          encoding: "7bit",
          mimetype: session.mimeType,
          destination: req.uploadStagingPath,
          filename: path.basename(assembledPath),
          path: assembledPath,
          size: assembled.size,
        }],
        ...(assembledThumbnail ? {
          thumbnail: [{
            fieldname: "thumbnail",
            originalname: thumbnailSession.filename,
            encoding: "7bit",
            mimetype: thumbnailSession.mimeType,
            destination: req.uploadStagingPath,
            filename: path.basename(assembledThumbnailPath),
            path: assembledThumbnailPath,
            size: assembledThumbnail.size,
          }],
        } : {}),
      };
      responseFinished = new Promise((resolve) => {
        res.once("finish", () => resolve(true));
        res.once("close", () => resolve(false));
      });
      await finalizeUploadedAsset(req, res);
      const responseWasSent = await responseFinished;
      if (responseWasSent && res.statusCode >= 200 && res.statusCode < 300) {
        try {
          await cleanupChunkUploadSession(assetRoot, req.params.uploadId);
          if (thumbnailUploadId) {
            await cleanupChunkUploadSession(assetRoot, thumbnailUploadId);
          }
        } catch (cleanupError) {
          console.error("Could not remove completed chunked upload session:", cleanupError);
        }
      }
    } catch (error) {
      if (req.uploadStagingPath) {
        await cleanupUploadStaging(req).catch((cleanupError) => {
          console.error("Could not clean assembled upload staging:", cleanupError);
        });
      }
      releaseContributorUploadLock(req);
      if (res.headersSent || res.destroyed) return;
      if (error.missingChunks) {
        return res.status(error.statusCode || 409).json({
          error: error.message,
          missing_chunks: error.missingChunks,
        });
      }
      return res.status(error.statusCode || 500).json({
        error: error.message || "Could not finalize chunked upload.",
      });
    }
  }
);

app.delete(
  "/upload/chunked/:uploadId",
  remoteChunkedUploadProxy,
  authenticateUploadRequest,
  async (req, res) => {
  try {
    const assetRoot = assetThumbnails.getOriginalAssetStorageRoot();
    await readSession(assetRoot, req.params.uploadId, req.uploadDecoded.user);
    await cleanupChunkUploadSession(assetRoot, req.params.uploadId);
    return res.status(204).end();
  } catch (error) {
    return res.status(error.statusCode || 500).json({ error: error.message || "Could not cancel chunked upload." });
  }
  }
);

app.post(
  "/images/:id/thumbnail/retry",
  (req, res, next) => authenticateToken(req, res, next),
  async (req, res) => {
    try {
      const assetId = Number(req.params.id);
      if (!Number.isSafeInteger(assetId) || assetId <= 0) {
        return res.status(400).json({ error: "Invalid asset ID" });
      }

      const imageResult = await pool.query(
        `SELECT id, uploaded_by, status FROM images WHERE id = $1`,
        [assetId]
      );
      const image = imageResult.rows[0];
      if (!image) return res.status(404).json({ error: "Asset not found" });

      const requesterResult = await pool.query(
        `SELECT role FROM users WHERE id = $1`,
        [req.user.id]
      );
      const requesterIsOwner = Number(image.uploaded_by) === Number(req.user.id);
      const requesterIsAdmin = String(requesterResult.rows[0]?.role || "").toLowerCase() === "admin";
      if (!requesterIsOwner && !requesterIsAdmin) {
        return res.status(404).json({ error: "Asset not found" });
      }
      if (!requesterIsAdmin && !["not_submitted", "draft", "upload_processing"].includes(String(image.status || "").toLowerCase())) {
        return res.status(403).json({ error: "Only private uploads can retry thumbnail processing." });
      }

      await pool.query(
        `UPDATE images SET thumbnail_status = 'PROCESSING', thumbnail_error = NULL WHERE id = $1`,
        [assetId]
      );
      await pool.query(
        `UPDATE asset_thumbnail_metadata
         SET status = 'PROCESSING', error_message = NULL, updated_at = NOW()
         WHERE asset_id = $1`,
        [assetId]
      );

      try {
        const jobId = await thumbnailQueue.queueAssetThumbnailJob(
          assetId,
          image.uploaded_by,
          { force: true }
        );
        return res.status(202).json({
          id: assetId,
          thumbnail_status: "PROCESSING",
          thumbnail_job_id: jobId
        });
      } catch (error) {
        await assetThumbnails.recordThumbnailQueueFailure(assetId, error);
        return res.status(503).json({ error: "Thumbnail retry could not be queued." });
      }
    } catch (error) {
      console.error("Thumbnail retry request failed", error);
      return res.status(500).json({ error: "Unable to retry thumbnail processing." });
    }
  }
);

app.post(
  "/my-uploads/:id/submit",
  (req, res, next) => authenticateToken(req, res, next),
  async (req, res) => {
    try {
      const assetId = Number(req.params.id);
      if (!Number.isSafeInteger(assetId) || assetId <= 0) {
        return res.status(400).json({ error: "Invalid asset ID" });
      }
      const requesterResult = await pool.query(
        `SELECT role FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (String(requesterResult.rows[0]?.role || "").toLowerCase() !== "contributor") {
        return res.status(403).json({ error: "Only contributors can submit assets for review." });
      }

      const assetResult = await pool.query(
        `SELECT id, uploaded_by, status, title, description, category, collection, keywords, type, filename, original_filename
         FROM images WHERE id = $1`,
        [assetId]
      );
      const asset = assetResult.rows[0];
      if (!asset || Number(asset.uploaded_by) !== Number(req.user.id)) {
        return res.status(404).json({ error: "Asset not found" });
      }
      if (!["not_submitted", "draft"].includes(String(asset.status || "").toLowerCase())) {
        return res.status(409).json({ error: "Only not-submitted assets can be submitted." });
      }
      const submittedCollection = resolveAssetCollection(
        asset.original_filename || asset.filename,
        asset.collection
      );
      if (
        !asset.title?.trim() ||
        !asset.description?.trim() ||
        !asset.category?.trim() ||
        !submittedCollection ||
        !asset.keywords?.trim() ||
        !asset.type?.trim()
      ) {
        return res.status(400).json({ error: "Complete the required metadata before submitting this asset." });
      }

      const submitted = await pool.query(
        `UPDATE images
         SET status = 'pending', collection = $3
         WHERE id = $1 AND uploaded_by = $2
           AND LOWER(COALESCE(status, '')) IN ('not_submitted', 'draft')
           AND EXISTS (
             SELECT 1 FROM asset_thumbnail_metadata
             WHERE asset_id = $1 AND status = 'READY' AND thumbnail_path IS NOT NULL
           )
         RETURNING *`,
        [assetId, req.user.id, submittedCollection]
      );
      if (submitted.rows.length === 0) {
        return res.status(409).json({ error: "This asset cannot be submitted until its thumbnail is ready." });
      }

      await recordBusinessEvent(pool, "ASSET_SUBMITTED", {
        userId: req.user.id,
        userRole: "contributor",
        assetId,
        assetTitle: submitted.rows[0].title,
        actorId: req.user.id,
        description: `Asset submitted for review: ${submitted.rows[0].title}`
      });
      return res.json(submitted.rows[0]);
    } catch (error) {
      console.error("Asset submission failed", error);
      return res.status(500).json({ error: "Unable to submit asset for review." });
    }
  }
);
/* ---------------- CREDITS HISTORY ---------------- */

app.get(
  "/credits/history",
  async (req, res) => {
    try {
      const authHeader = req.headers["authorization"];

      // If ?all=true and no auth header, return global latest 50 (public view)
      if (req.query.all === 'true' && !authHeader) {
        const history = await pool.query(
          `
          SELECT ch.id, ch.credits, ch.payment_method, ch.transaction_id, ch.amount_paid, ch.currency, ch.created_at, u.username, u.email
          FROM credits_history ch
          LEFT JOIN users u ON ch.user_id = u.id
          ORDER BY ch.created_at DESC
          LIMIT 50
          `
        );
        return res.json(history.rows || []);
      }

      if (!authHeader) {
        return res.status(401).json("Access denied");
      }

      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);

      // If authenticated and ?all=true, only allow admins to fetch global view
      if (req.query.all === 'true') {
        const u = await pool.query(`SELECT role FROM users WHERE id = $1`, [decoded.user]);
        if (u.rows.length > 0 && u.rows[0].role === 'admin') {
          const history = await pool.query(
            `
            SELECT ch.id, ch.credits, ch.payment_method, ch.transaction_id, ch.amount_paid, ch.currency, ch.created_at, u.username, u.email
            FROM credits_history ch
            LEFT JOIN users u ON ch.user_id = u.id
            ORDER BY ch.created_at DESC
            LIMIT 50
            `
          );
          return res.json(history.rows || []);
        }
        // Non-admins fall through to per-user view
      }

      const history = await pool.query(
        `
        SELECT ch.id, ch.credits, ch.payment_method, ch.transaction_id, ch.amount_paid, ch.currency, ch.created_at, u.username, u.email
        FROM credits_history ch
        LEFT JOIN users u ON ch.user_id = u.id
        WHERE ch.user_id = $1
        ORDER BY ch.created_at DESC
        LIMIT 50
        `,
        [decoded.user]
      );

      res.json(history.rows || []);
    } catch (err) {
      console.error(err);
      res.status(500).send("Failed to fetch credit history");
    }
  }
);

/* ---------------- CONTRIBUTOR PAYOUT REQUESTS ---------------- */

const decodeAuthUser = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) throw new Error("Access denied");
  return verifyJwtToken(authHeader.split(" ")[1]).user;
};

app.post("/payout-requests", payoutUpload.single("cancelled_check"), async (req, res) => {
  let client;
  try {
    const userId = decodeAuthUser(req);
    const requestedCredits = Number(req.body.requested_credits);
    const { email, phone, whatsapp } = req.body;
    if (!Number.isInteger(requestedCredits) || requestedCredits < 100) return res.status(400).json({ error: "Minimum payout request is 100 credits" });
    if (!email || !phone || !whatsapp || !req.file) return res.status(400).json({ error: "Email, phone, WhatsApp number and cancelled check are required" });
    if (!/^\d+$/.test(String(phone).trim()) || !/^\d+$/.test(String(whatsapp).trim())) return res.status(400).json({ error: "Phone and WhatsApp numbers must contain digits only" });

    client = await pool.connect();
    await client.query("BEGIN");
    const userResult = await client.query("SELECT username, role, COALESCE(credits, 0) AS credits FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const user = userResult.rows[0];
    if (!user || user.role !== "contributor") throw new Error("Only contributors can request payouts");
    const earningsResult = await client.query(
      `SELECT GREATEST(
         COALESCE((SELECT SUM(earnings) FROM images WHERE uploaded_by = $1), 0) +
         COALESCE((SELECT SUM(amount_paid) FROM credits_history WHERE user_id = $1 AND payment_method = 'redeem'), 0) -
         COALESCE((SELECT SUM(requested_credits) FROM payout_requests WHERE contributor_id = $1 AND status <> 'rejected'), 0),
         0
       ) AS unpaid_earnings`,
      [userId]
    );
    const unpaidEarnings = Number(earningsResult.rows[0]?.unpaid_earnings || 0);
    if (requestedCredits > Math.floor(unpaidEarnings)) throw new Error("Requested credits exceed your available unpaid earnings");
    if (Number(user.credits) < requestedCredits) throw new Error("Requested credits exceed your available balance");

    const relativePath = path.relative(path.join(__dirname, "uploads"), req.file.path).split(path.sep).join("/");
    const requestResult = await client.query(
      `INSERT INTO payout_requests (contributor_id, requested_credits, email, phone, whatsapp, cancelled_check_path)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [userId, requestedCredits, email.trim(), phone.trim(), whatsapp.trim(), relativePath]
    );
    await client.query("UPDATE users SET credits = COALESCE(credits, 0) - $1 WHERE id = $2", [requestedCredits, userId]);
    await client.query("COMMIT");
    await recordBusinessEvent(pool, "PAYOUT_REQUESTED", {
      userId,
      userRole: "contributor",
      description: `Payout requested: ${requestedCredits} credits`,
      metadata: { requestedCredits }
    });
    res.status(201).json(requestResult.rows[0]);
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    const statusCode = /Access denied|invalid token/i.test(err.message) ? 401 : /exceed|Minimum|required|contributors/i.test(err.message) ? 400 : 500;
    res.status(statusCode).json({ error: err.message || "Failed to submit payout request" });
  } finally {
    client?.release();
  }
});

app.get("/payout-requests", async (req, res) => {
  try {
    const userId = decodeAuthUser(req);
    const result = await pool.query(
      `SELECT pr.*, u.username, u.email AS account_email
       FROM payout_requests pr JOIN users u ON u.id = pr.contributor_id
       WHERE pr.contributor_id = $1 ORDER BY pr.created_at DESC LIMIT 100`,
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(401).json({ error: err.message || "Access denied" });
  }
});

app.post("/redeem-credits", async (req, res) => {
  let client;
  try {
    const userId = decodeAuthUser(req);
    const credits = Number(req.body?.credits);
    if (!Number.isInteger(credits) || credits < 50) return res.status(400).json({ error: "Minimum redemption is 50 credits" });
    client = await pool.connect();
    await client.query("BEGIN");
    const userResult = await client.query(
      "UPDATE users SET credits = COALESCE(credits, 0) - $1 WHERE id = $2 AND COALESCE(credits, 0) >= $1 RETURNING credits",
      [credits, userId]
    );
    if (!userResult.rows[0]) throw new Error("Insufficient credits");
    await client.query(
      `INSERT INTO credits_history (user_id, credits, payment_method, amount_paid, currency)
       VALUES ($1, $2::integer, 'redeem', $2::numeric, 'INR')`,
      [userId, credits]
    );
    await client.query("COMMIT");
    res.json({ credits_redeemed: credits, remaining_credits: userResult.rows[0].credits });
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    res.status(/Insufficient|Minimum/i.test(err.message) ? 400 : 401).json({ error: err.message || "Failed to redeem credits" });
  } finally {
    client?.release();
  }
});

app.get("/admin/payout-requests", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT pr.*, u.username, u.email AS account_email
       FROM payout_requests pr JOIN users u ON u.id = pr.contributor_id
       ORDER BY pr.created_at DESC LIMIT 500`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Failed to load payout requests" });
  }
});

app.put("/admin/payout-requests/:id/status", verifyAdmin, async (req, res) => {
  try {
    const allowedStatuses = ["reviewed", "approved", "rejected", "payment_done"];
    const { status, admin_note } = req.body || {};
    if (!allowedStatuses.includes(status)) return res.status(400).json({ error: "Invalid payout status" });
    const adminId = decodeAuthUser(req);
    const result = await pool.query(
      `UPDATE payout_requests
       SET status = $1, admin_note = $2, reviewed_by = $3, reviewed_at = CASE WHEN $1 = 'reviewed' THEN NOW() ELSE reviewed_at END,
           paid_at = CASE WHEN $1 = 'payment_done' THEN NOW() ELSE paid_at END, updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [status, admin_note || null, adminId, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Payout request not found" });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Failed to update payout status" });
  }
});

app.get("/admin/credit-requests", verifyAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT o.id AS order_id, o.order_number, o.payment_status, o.order_status, o.created_at,
             u.id AS customer_id, u.username, u.email, u.full_name,
             u.phone, oi.credit_amount, oi.quantity,
             (
               SELECT MAX(previous.created_at) FROM orders previous
               JOIN order_items previous_item ON previous_item.order_id = previous.id
               WHERE previous.customer_id = o.customer_id
                 AND previous.order_type = 'credit_purchase'
                 AND previous.id < o.id
             ) AS previous_requested_at,
             (
               SELECT COALESCE(SUM(previous_item.credit_amount * previous_item.quantity), 0)
               FROM orders previous
               JOIN order_items previous_item ON previous_item.order_id = previous.id
               WHERE previous.customer_id = o.customer_id
                 AND previous.order_type = 'credit_purchase'
                 AND previous.id < o.id
             ) AS previous_requested_credits
      FROM orders o
      JOIN users u ON u.id = o.customer_id
      JOIN order_items oi ON oi.order_id = o.id
      WHERE o.order_type = 'credit_purchase'
      ORDER BY o.created_at DESC, o.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load credit requests" });
  }
});

app.put("/admin/credit-requests/:id/status", verifyAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { status } = req.body || {};
    if (!["approved", "rejected"].includes(status)) return res.status(400).json({ error: "Invalid credit request status" });
    await client.query("BEGIN");
    const requestResult = await client.query(
      `SELECT o.id, o.customer_id, o.order_number, o.order_status, u.username
       FROM orders o JOIN users u ON u.id = o.customer_id
       WHERE o.id = $1 AND o.order_type = 'credit_purchase'
       FOR UPDATE OF o`,
      [req.params.id]
    );
    const request = requestResult.rows[0];
    if (!request) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Credit request not found" });
    }
    if (request.order_status !== "pending") {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Credit request has already been decided" });
    }
    const creditsResult = await client.query("SELECT COALESCE(SUM(credit_amount * quantity), 0)::int AS credits FROM order_items WHERE order_id = $1", [request.id]);
    request.credits = Number(creditsResult.rows[0]?.credits || 0);

    if (status === "approved") {
      await client.query("UPDATE users SET credits = COALESCE(credits, 0) + $1 WHERE id = $2", [request.credits, request.customer_id]);
      await client.query("UPDATE order_items SET download_status = 'available' WHERE order_id = $1", [request.id]);
      await client.query("UPDATE orders SET payment_status = 'paid', order_status = 'completed', download_status = 'available', updated_at = NOW() WHERE id = $1", [request.id]);
    } else {
      await client.query("UPDATE order_items SET download_status = 'blocked' WHERE order_id = $1", [request.id]);
      await client.query("UPDATE orders SET payment_status = 'failed', order_status = 'cancelled', download_status = 'blocked', updated_at = NOW() WHERE id = $1", [request.id]);
    }
    await client.query("INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1, $2, FALSE, NOW())", [request.username, `Credit request ${request.order_number} was ${status}.`]);
    await client.query("COMMIT");
    res.json({ success: true, status });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Failed to update credit request" });
  } finally {
    client.release();
  }
});

/* ---------------- TRACK KEYWORD SEARCH ---------------- */

app.post("/search-keyword", async (req, res) => {
  try {
    const { keyword } = req.body;

    if (!keyword || keyword.trim() === "") {
      return res.json({
        success: false,
      });
    }

    const cleanKeyword = keyword.trim().toLowerCase();

    const existing = await pool.query(
      `
      SELECT id
      FROM keyword_searches
      WHERE keyword = $1
      `,
      [cleanKeyword]
    );

    if (existing.rows.length === 0) {
      await pool.query(
        `
        INSERT INTO keyword_searches
        (
          keyword,
          search_count,
          created_at,
          updated_at
        )
        VALUES
        (
          $1,
          1,
          NOW(),
        ON CONFLICT (user_id, image_id) DO UPDATE SET image_id = EXCLUDED.image_id
        )
        `,
        [cleanKeyword]
      );
    } else {
      await pool.query(
        `
        UPDATE keyword_searches
        SET
          search_count = search_count + 1,
          updated_at = NOW()
        WHERE keyword = $1
        `,
        [cleanKeyword]
      );
    }

    res.json({
      success: true,
    });

  } catch (err) {

    console.error(err);

    res.status(500).json({
      success: false,
    });

  }
});
/* ---------------- GET ALL IMAGES ---------------- */

app.get("/catalog/facets", async (req, res) => {
  try {
    const [totalResult, categoryResult, collectionResult] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total_images FROM images WHERE LOWER(COALESCE(status, '')) = 'approved'"),
      pool.query(`
        SELECT category_value AS name, COUNT(DISTINCT images.id)::int AS count
        FROM images
        CROSS JOIN LATERAL unnest(string_to_array(COALESCE(images.category, ''), ',')) AS category_values(category_value)
        WHERE LOWER(COALESCE(images.status, '')) = 'approved'
          AND TRIM(category_value) <> ''
        GROUP BY category_value
        ORDER BY category_value
      `),
      pool.query(`
        SELECT TRIM(collection) AS name, COUNT(*)::int AS count
        FROM images
        WHERE LOWER(COALESCE(status, '')) = 'approved'
          AND TRIM(COALESCE(collection, '')) <> ''
        GROUP BY TRIM(collection)
        ORDER BY TRIM(collection)
      `),
    ]);

    res.json({
      totalImages: Number(totalResult.rows[0]?.total_images || 0),
      categoryCounts: categoryResult.rows,
      collectionCounts: collectionResult.rows,
    });
  } catch (err) {
    console.error("Failed to load catalog facets", err.message || err);
    res.status(500).json({ error: "Failed to load catalog facets" });
  }
});

app.get("/images", async (req, res) => {

  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const offset = (page - 1) * limit;
    const category = String(req.query.category || "").trim();
    const collection = String(req.query.collection || "").trim();
    const search = String(req.query.search || "").trim();
    const sort = String(req.query.sort || "newest").toLowerCase();
    const featuredOnly = String(req.query.featured || "").trim().toLowerCase() === "true";
    const values = [];
    const addValue = (value) => {
      values.push(value);
      return `$${values.length}`;
    };

    let where = "WHERE LOWER(COALESCE(images.status, '')) = 'approved'";
    if (featuredOnly) where += " AND images.is_featured = TRUE";
    const normalizedCategory = category.toLowerCase().trim();
    if (normalizedCategory && normalizedCategory !== "all") {
      let categoryTerms = [normalizedCategory];
      if (["photos", "photo", "images", "image", "photography", "photographies"].some((alias) => normalizedCategory.includes(alias))) {
        categoryTerms = ["photo", "photograph", "image"];
      } else if (["vector", "illustration"].some((alias) => normalizedCategory.includes(alias))) {
        categoryTerms = ["vector", "illustration"];
      } else if (["video", "animation", "motion"].some((alias) => normalizedCategory.includes(alias))) {
        categoryTerms = ["video", "animation", "motion"];
      } else if (normalizedCategory.includes("template")) {
        categoryTerms = ["template"];
      } else if (normalizedCategory.includes("psd")) {
        categoryTerms = ["psd"];
      } else if (normalizedCategory.includes("abstract")) {
        categoryTerms = ["abstract"];
      }
      const categoryPatterns = addValue(categoryTerms.map((term) => `%${term}%`));
      const categoryValue = addValue(normalizedCategory);
      where += ` AND EXISTS (
        SELECT 1
        FROM unnest(string_to_array(COALESCE(images.category, ''), ',')) AS category_values(category_value)
        WHERE LOWER(TRIM(category_value)) LIKE ANY(${categoryPatterns}::text[])
          OR ${categoryValue} LIKE '%' || LOWER(TRIM(category_value)) || '%'
      )`;
    }

    const normalizedCollection = collection.toLowerCase().trim();
    if (normalizedCollection && normalizedCollection !== "all") {
      const collectionPattern = addValue(`%${normalizedCollection}%`);
      where += ` AND LOWER(TRIM(COALESCE(images.collection, ''))) LIKE ${collectionPattern}`;
    }

    if (search) {
      const searchPattern = addValue(`%${search}%`);
      where += ` AND (
        COALESCE(images.title, '') ILIKE ${searchPattern}
        OR COALESCE(images.category, '') ILIKE ${searchPattern}
        OR COALESCE(images.keywords, '') ILIKE ${searchPattern}
      )`;
    }

    const orderBy = {
      newest: `CASE
        WHEN LOWER(COALESCE(images.status, '')) = 'approved'
          AND COALESCE(images.is_upcoming, FALSE) = TRUE
          AND images.reviewed_at IS NOT NULL
          AND images.reviewed_at <= NOW()
          AND images.upcoming_starts_at > NOW()
        THEN 0
        WHEN LOWER(COALESCE(images.status, '')) = 'approved'
          AND (images.reviewed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date =
              (NOW() AT TIME ZONE 'Asia/Kolkata')::date
        THEN 1
        ELSE 2
      END,
      images.reviewed_at DESC NULLS LAST,
      images.created_at DESC NULLS LAST,
      images.id DESC`,
      oldest: "images.created_at ASC NULLS LAST, images.id ASC",
      likes: "images.likes DESC NULLS LAST, images.id DESC",
      downloads: "images.downloads DESC NULLS LAST, images.id DESC",
      views: "images.views DESC NULLS LAST, images.id DESC",
    }[sort] || "images.created_at DESC NULLS LAST, images.id DESC";

    const limitParameter = addValue(limit);
    const offsetParameter = addValue(offset);
    const [statsResult, imagesResult] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total_images,
          COALESCE(SUM(images.likes), 0) AS total_likes,
          COALESCE(SUM(images.downloads), 0) AS total_downloads,
          COALESCE(SUM(images.views), 0) AS total_views
        FROM images
        ${where}
      `, values.slice(0, values.length - 2)),
      pool.query(`
        SELECT images.*, users.username
        FROM images
        LEFT JOIN users ON images.uploaded_by = users.id
        ${where}
        ORDER BY ${orderBy}
        LIMIT ${limitParameter} OFFSET ${offsetParameter}
      `, values),
    ]);

    res.json({
      images: sanitizePublicAssets(imagesResult.rows),
      totalImages: Number(statsResult.rows[0]?.total_images || 0),
      totalLikes: Number(statsResult.rows[0]?.total_likes || 0),
      totalDownloads: Number(statsResult.rows[0]?.total_downloads || 0),
      totalViews: Number(statsResult.rows[0]?.total_views || 0),
    });

  } catch (err) {

    console.error(err.message);

    res.status(500).json({ error: "Failed to load images" });

  }

});

/* ---------------- GET MANUALLY SELECTED TRENDING IMAGES ---------------- */

app.get("/images/trending", async (req, res) => {
  try {
    const requestedLimit = req.query.limit === undefined
      ? null
      : Math.max(1, Math.min(1000, parseInt(req.query.limit, 10) || 5));

    const result = await pool.query(
      `
            SELECT id, title, filename, thumbnail_url, thumbnail_status, thumbnail_generated_at,
              downloads, auto_trending_downloads AS "autoTrendingDownloads",
              COALESCE(auto_trending_expires_at > NOW(), FALSE) AS "isAutoTrending",
              views, likes, uploaded_by, is_upcoming, upcoming_starts_at
      FROM images
      WHERE LOWER(COALESCE(status, '')) IN ('approved', 'published', 'live')
        AND (
          COALESCE(manual_trending_expires_at > NOW(), FALSE)
          OR COALESCE(auto_trending_expires_at > NOW(), FALSE)
        )
      ORDER BY CASE
        WHEN (reviewed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date =
             (NOW() AT TIME ZONE 'Asia/Kolkata')::date
        THEN 0 ELSE 1
      END,
      CASE
        WHEN COALESCE(auto_trending_expires_at > NOW(), FALSE)
        THEN auto_trending_downloads
        ELSE downloads
      END DESC NULLS LAST, downloads DESC NULLS LAST, id DESC
      ${requestedLimit === null ? "" : "LIMIT $1"}
      `,
      requestedLimit === null ? [] : [requestedLimit]
    );

    res.json(sanitizePublicAssets(result.rows));
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch trending images");
  }

});
/* ---------------- MONTHLY DOWNLOAD CHART ---------------- */

app.get("/api/monthly-downloads/:userId", async (req, res) => {

  const { userId } = req.params;

  try {

    const result = await pool.query(
      `
      SELECT
        TO_CHAR(downloaded_at, 'Mon') AS month,
        COUNT(*) AS downloads
      FROM downloads
      WHERE user_id = $1
      GROUP BY month,
               DATE_TRUNC('month', downloaded_at)
      ORDER BY DATE_TRUNC('month', downloaded_at)
      `,
      [userId]
    );

    res.json(result.rows);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      error: "Failed to load chart"
    });

  }

});

/* ---------------- GET RELATED IMAGES ---------------- */

app.get("/images/related/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const sourceResult = await pool.query(
      `SELECT category, collection, keywords FROM images WHERE id = $1`,
      [id]
    );

    if (sourceResult.rows.length === 0) {
      return res.json([]);
    }

    const source = sourceResult.rows[0];
    const keywords = String(source.keywords || "")
      .split(/[\s,]+/)
      .map((keyword) => keyword.trim().toLowerCase())
      .filter((keyword) => keyword.length > 1);

    const category = String(source.category || "").trim().toLowerCase();
    const collection = String(source.collection || "").trim().toLowerCase();

    if (!category && !collection && keywords.length === 0) {
      return res.json([]);
    }

    const related = await pool.query(
      `
      SELECT images.*, users.username,
        (
          CASE WHEN LOWER(COALESCE(images.collection, '')) = $2 AND $2 <> '' THEN 5 ELSE 0 END +
          CASE WHEN LOWER(COALESCE(images.category, '')) = $3 AND $3 <> '' THEN 4 ELSE 0 END +
          COALESCE((
            SELECT COUNT(*)
            FROM unnest($4::text[]) AS keyword
            WHERE LOWER(COALESCE(images.keywords, '')) LIKE '%' || keyword || '%'
          ), 0)
        ) AS relevance
      FROM images
      LEFT JOIN users ON images.uploaded_by = users.id
      WHERE images.status = 'approved'
        AND images.id <> $1
        AND (
          (LOWER(COALESCE(images.collection, '')) = $2 AND $2 <> '') OR
          (LOWER(COALESCE(images.category, '')) = $3 AND $3 <> '') OR
          EXISTS (
            SELECT 1
            FROM unnest($4::text[]) AS keyword
            WHERE LOWER(COALESCE(images.keywords, '')) LIKE '%' || keyword || '%'
          )
        )
      ORDER BY relevance DESC, images.updated_at DESC, images.created_at DESC, images.id DESC
      LIMIT 12
      `,
      [id, collection, category, keywords]
    );

    return res.json(sanitizePublicAssets(related.rows));
  } catch (err) {
    console.error("Related images error", err);
    return res.status(500).json({ error: "Failed to fetch related images" });
  }
});

/* ---------------- GET SINGLE IMAGE ---------------- */

app.get("/images/upcoming-status", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const rawIds = String(req.query.ids || "").split(",").map((id) => id.trim());
  const ids = [...new Set(rawIds)];
  if (
    ids.length === 0 ||
    ids.length > 1000 ||
    ids.some((id) => !/^\d+$/.test(id))
  ) {
    return res.status(400).json({ error: "Invalid upcoming asset IDs" });
  }

  try {
    const result = await pool.query(
      `
      WITH requested_ids AS (
        SELECT UNNEST($1::bigint[]) AS id
      ),
      database_clock AS (
        SELECT NOW() AS server_now
      )
      SELECT database_clock.server_now,
        requested_ids.id,
        COALESCE(images.is_upcoming, FALSE) AS is_upcoming,
        images.upcoming_starts_at
      FROM requested_ids
      CROSS JOIN database_clock
      LEFT JOIN images
        ON images.id = requested_ids.id
        AND LOWER(COALESCE(images.status, '')) IN ('approved', 'published', 'live')
      `,
      [ids]
    );

    res.json({
      server_now: result.rows[0]?.server_now,
      assets: result.rows.map(({ id, is_upcoming, upcoming_starts_at }) => ({
        id,
        is_upcoming,
        upcoming_starts_at,
      })),
    });
  } catch (error) {
    console.error("Failed to refresh upcoming asset status", error.message || error);
    res.status(500).json({ error: "Failed to refresh upcoming asset status" });
  }
});

app.get(
  "/images/:id",
  async (req, res) => {

    try {
      const { id } = req.params;

      const image =
        await pool.query(

          `
          SELECT id, title, filename, category, keywords, created_at, downloads, views, likes,
            uploaded_by,
            status, collection, description, type, file_size, extension, mime_type, original_filename,
            thumbnail_url, thumbnail_generated_at, thumbnail_status,
            is_upcoming, upcoming_starts_at
          FROM images
          WHERE id = $1
          `,

          [id]

        );

      if (
        image.rows.length === 0
      ) {

        return res.status(404).json(
          "Image not found"
        );

      }

      const hasCredentials = Boolean(req.headers["authorization"] || req.cookies?.authToken);
      const isApproved = String(image.rows[0].status || "").trim().toLowerCase() === "approved";

      if (!isApproved || hasCredentials) {
        await authenticateToken(req, res, () => {});
        if (res.headersSent) return;
        if (!isApproved && !(await authorizeAssetOwnerOrAdmin(req, res, image.rows[0]))) {
          if (!res.headersSent) return res.status(404).json("Image not found");
          return;
        }

        const authenticatedImage = await pool.query(
          `
          SELECT *
          FROM images
          WHERE id = $1
          `,
          [id]
        );

        if (authenticatedImage.rows.length === 0) {
          return res.status(404).json("Image not found");
        }

        return res.json(sanitizePublicAsset(authenticatedImage.rows[0]));
      }

      const publicImage = sanitizePublicAsset(image.rows[0]);
      delete publicImage.uploaded_by;
      res.json(publicImage);

    } catch (err) {

      console.error(err.message);

      res.status(500).send(
        "Fetch image error"
      );

    }

  }
);

/* ---------------- INCREASE VIEW COUNT ---------------- */

app.put(
  "/images/:id/view",
  async (req, res) => {

    try {

      const { id } = req.params;

      const updatedImage =
        await pool.query(

          `
          WITH updated_image AS (
            UPDATE images
            SET views = COALESCE(views, 0) + 1
            WHERE id = $1
            RETURNING *
          ),
          recorded_view AS (
            INSERT INTO activity_events (event_type, asset_id, description)
            SELECT 'ASSET_VIEWED', id, 'Asset viewed'
            FROM updated_image
            RETURNING asset_id
          )
          SELECT updated_image.*
          FROM updated_image
          JOIN recorded_view ON recorded_view.asset_id = updated_image.id
          `,

          [id]

        );

      if (
        updatedImage.rows.length === 0
      ) {

        return res.status(404).json(
          "Image not found"
        );

      }

      res.json(
        updatedImage.rows[0]
      );

    } catch (err) {

      console.error(err.message);

      res.status(500).send(
        "View update error"
      );

    }

  }
);

/* ---------------- LIKE IMAGE ---------------- */

app.post(
  "/images/:id/share",
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({ error: "A valid asset ID is required" });
      }

      const imageResult = await pool.query(
        "SELECT id, title, uploaded_by, status FROM images WHERE id = $1",
        [id]
      );
      if (!imageResult.rows.length) {
        return res.status(404).json({ error: "Asset not found" });
      }

      let userId = null;
      let userRole = null;
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith("Bearer ")) {
        try {
          const decoded = verifyJwtToken(authHeader.split(" ")[1]);
          userId = decoded.user || null;
          const userResult = await pool.query(
            "SELECT role FROM users WHERE id = $1",
            [userId]
          );
          userRole = userResult.rows[0]?.role || null;
        } catch (_) {}
      }

      await recordBusinessEvent(pool, "ASSET_SHARED", {
        userId,
        userRole,
        assetId: id,
        description: `Asset shared: ${imageResult.rows[0].title || "Untitled"}`
      });

      return res.json({ recorded: true, assetId: id });
    } catch (error) {
      console.error("Asset share tracking failed:", error.message || error);
      return res.status(500).json({ error: "Failed to record asset share" });
    }
  }
);

app.put(
  "/images/:id/like",
  async (req, res) => {

    try {

      const { id } = req.params;

      const updatedImage =
        await pool.query(

          `
          UPDATE images
          SET likes = COALESCE(likes, 0) + 1
          WHERE id = $1
          RETURNING *
          `,

          [id]

        );

      if (
        updatedImage.rows.length === 0
      ) {

        return res.status(404).json(
          "Image not found"
        );

      }
      const image =
  updatedImage.rows[0];
  const owner =
  await pool.query(
    `
    SELECT username, email, full_name
    FROM users
    WHERE id = $1
    `,
    [image.uploaded_by]
  );

await triggerNotificationEvent('favorite', {
  email: owner.rows[0]?.email,
  id: image.uploaded_by,
  role: 'contributor',
  username: owner.rows[0]?.username,
  full_name: owner.rows[0]?.full_name || owner.rows[0]?.username
});

await recordBusinessEvent(pool, "ASSET_LIKED", {
  userId: image.uploaded_by,
  userRole: 'contributor',
  assetId: image.id,
  description: `Asset liked: ${image.title}`
});

await pool.query(
  `
  INSERT INTO notifications
(
  username,
  message,
  is_read
)
VALUES
(
  $1,
  $2,
  FALSE
)
  `,
  [
  owner.rows[0].username,
  `❤️ Someone liked your image "${image.title}"`
]
);

      res.json(
        updatedImage.rows[0]
      );

    } catch (err) {

      console.error(err.message);

      res.status(500).send(
        "Like error"
      );

    }

  }
);

/* ---------------- DOWNLOAD IMAGE ---------------- */

async function getSubscriptionDownloadEntitlement(userId) {
  await pool.query(
    `WITH ended_subscriptions AS (
       SELECT
         cs.id,
         CASE
           WHEN cs.custom_permissions->>'download_limit' ~ '^-?[0-9]+([.][0-9]+)?$'
             THEN (cs.custom_permissions->>'download_limit')::numeric
           ELSE NULL
         END AS download_limit,
         COALESCE(subscription_downloads.used_downloads, 0)::numeric AS used_downloads,
         subscription_downloads.last_download_at
       FROM custom_subscriptions cs
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*)::int AS used_downloads,
           MAX(dl.downloaded_at) AS last_download_at
         FROM downloads dl
         WHERE dl.user_id = cs.customer_id
           AND dl.subscription_id = cs.id
           AND (cs.custom_start_date IS NULL OR dl.downloaded_at >= cs.custom_start_date)
           AND (cs.custom_end_date IS NULL OR dl.downloaded_at < cs.custom_end_date + INTERVAL '1 day')
       ) subscription_downloads ON TRUE
       WHERE cs.customer_id = $1
         AND cs.status = 'active'
         AND cs.custom_end_date IS NOT NULL
         AND cs.custom_end_date < CURRENT_DATE
     )
     UPDATE custom_subscriptions cs
     SET status = CASE
           WHEN ended_subscriptions.download_limit > 0
             AND ended_subscriptions.used_downloads >= ended_subscriptions.download_limit
             THEN 'completed'
           ELSE 'expired'
         END,
         completed_at = CASE
           WHEN ended_subscriptions.download_limit > 0
             AND ended_subscriptions.used_downloads >= ended_subscriptions.download_limit
             THEN COALESCE(cs.completed_at, ended_subscriptions.last_download_at)
           ELSE cs.completed_at
         END,
         updated_at = now()
     FROM ended_subscriptions
     WHERE cs.id = ended_subscriptions.id`,
    [userId]
  );
  const subscriptionResult = await pool.query(
    `SELECT id, custom_start_date, custom_end_date, custom_permissions
     FROM custom_subscriptions
     WHERE customer_id = $1
       AND status = 'active'
       AND (custom_start_date IS NULL OR custom_start_date <= CURRENT_DATE)
       AND (custom_end_date IS NULL OR custom_end_date >= CURRENT_DATE)
     ORDER BY created_at ASC, id ASC`,
    [userId]
  );
  for (const subscription of subscriptionResult.rows) {
    const permissions = subscription.custom_permissions || {};
    const limit = Number(permissions.download_limit);
    if (!Number.isFinite(limit) || limit < 0) return { subscription, unlimited: true };
    const usedResult = await pool.query(
      `SELECT COUNT(*)::int AS used
       FROM downloads
       WHERE user_id = $1 AND subscription_id = $4
         AND ($2::date IS NULL OR downloaded_at >= $2::date)
         AND ($3::date IS NULL OR downloaded_at <= ($3::date + INTERVAL '1 day'))`,
      [userId, subscription.custom_start_date, subscription.custom_end_date, subscription.id]
    );
    const used = Number(usedResult.rows[0]?.used || 0);
    if (used < limit) return { subscription, unlimited: false, limit, used, remaining: limit - used };
    if (limit <= 0) continue;
    await pool.query(
      `UPDATE custom_subscriptions
       SET status = 'completed',
           completed_at = COALESCE(completed_at, (
             SELECT MAX(downloaded_at)
             FROM downloads
             WHERE user_id = $2
               AND subscription_id = $1
               AND ($3::date IS NULL OR downloaded_at >= $3::date)
               AND ($4::date IS NULL OR downloaded_at < ($4::date + INTERVAL '1 day'))
           ), now()),
           updated_at = now()
       WHERE id = $1 AND status = 'active'`,
      [subscription.id, userId, subscription.custom_start_date, subscription.custom_end_date]
    );
  }
  return null;
}

app.put(
  "/images/:id/download",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const userId =
        decoded.user;

      /* CHECK USER CREDITS */

      const user =
        await pool.query(

          `
          SELECT credits, username, full_name
          FROM users
          WHERE id = $1
          `,

          [userId]

        );

      const subscriptionEntitlement = await getSubscriptionDownloadEntitlement(userId);
      const hasSubscriptionAccess = Boolean(subscriptionEntitlement && (subscriptionEntitlement.unlimited || subscriptionEntitlement.remaining > 0));
      if (subscriptionEntitlement && !hasSubscriptionAccess) {
        return res.status(400).json("Subscription download limit reached or plan expired");
      }

      if (
        !hasSubscriptionAccess && Number(
          user.rows[0].credits
        ) < 1
      ) {

        return res.status(400).json(
          "Not enough credits"
        );

      }

      /* DEDUCT 1 CREDIT */

      if (!hasSubscriptionAccess) await pool.query(

        `
        UPDATE users
        SET credits = credits - 1
        WHERE id = $1
        `,

        [userId]

      );

      const { id } = req.params;
      await pool.query(

  `
  INSERT INTO downloads
  (
    user_id,
    image_id,
    subscription_id
  )
  VALUES
  (
    $1,
    $2,
    $3
  )
  `,

  [
    userId,
    id,
    hasSubscriptionAccess ? subscriptionEntitlement.subscription.id : null
  ]

);

      const updatedImage =
        await pool.query(

          `
          UPDATE images
          SET earnings = COALESCE(earnings,0) + 0.25
          WHERE id = $1
          RETURNING *
          `,

          [id]

        );

      if (
        updatedImage.rows.length === 0
      ) {

        return res.status(404).json(
          "Image not found"
        );

      }
      if (
        hasSubscriptionAccess
        && !subscriptionEntitlement.unlimited
        && subscriptionEntitlement.remaining === 1
      ) {
        await pool.query(
          `UPDATE custom_subscriptions
           SET status = 'completed', completed_at = COALESCE(completed_at, now()), updated_at = now()
           WHERE id = $1 AND status = 'active'`,
          [subscriptionEntitlement.subscription.id]
        );
      }
      const image =
  updatedImage.rows[0];
      const owner =
  await pool.query(
    `
    SELECT username, email
    FROM users
    WHERE id = $1
    `,
    [image.uploaded_by]
  );

      if (hasSubscriptionAccess) {
        const orderNumber = await getSubscriptionOrderNumber();
        const invoiceNumber = await getSubscriptionInvoiceNumber();
        const transactionId = await getNextTransactionId();
        const orderResult = await pool.query(
          `INSERT INTO orders (
             order_number, invoice_number, customer_id, customer_name, subscription_id,
             order_type, currency, subtotal, total_amount, payment_gateway,
             payment_method, transaction_id, payment_status, order_status,
             download_status, assets_count, downloads_count, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,'subscription_download','USD',0,0,'subscription','subscription',$6,'paid','completed','available',1,1,NOW(),NOW())
           RETURNING id`,
          [
            orderNumber,
            invoiceNumber,
            userId,
            user.rows[0]?.full_name || user.rows[0]?.username || 'Customer',
            subscriptionEntitlement.subscription.id,
            transactionId
          ]
        );
        const orderId = orderResult.rows[0].id;
        const license = 'Subscription access';

        await pool.query(
          `INSERT INTO order_items (
             order_id, asset_id, title, category, license, contributor_id,
             contributor_username, quantity, unit_price, total_price,
             currency, download_status, created_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,1,0,0,'USD','available',NOW())`,
          [orderId, image.id, image.title, image.category || null, license, image.uploaded_by, owner.rows[0]?.username || null]
        );

        const downloadToken = crypto.randomBytes(12).toString('hex');
        await pool.query(
          `INSERT INTO customer_downloads (
             user_id, image_id, order_id, download_token, license,
             expires_at, is_active, created_at
           ) VALUES ($1,$2,$3,$4,$5,NOW() + INTERVAL '100 days',TRUE,NOW())`,
          [userId, image.id, orderId, downloadToken, license]
        );

        await pool.query(
          `INSERT INTO payments (
             order_id, amount, currency, gateway, transaction_id,
             status, response, created_at
           ) VALUES ($1,0,'USD','subscription',$2,'paid',$3,NOW())`,
          [orderId, transactionId, JSON.stringify({ subscriptionId: subscriptionEntitlement.subscription.id })]
        );
      }

      if (owner.rows[0]?.email) {
        await triggerNotificationEvent('download', {
          id: image.uploaded_by,
          role: 'contributor',
          email: owner.rows[0].email,
          username: owner.rows[0].username,
          full_name: owner.rows[0].username
        });
      }

      await recordBusinessEvent(pool, "ASSET_DOWNLOADED", {
        userId,
        userRole: 'customer',
        assetId: image.id,
        notifyUserIds: [userId, image.uploaded_by],
        assetTitle: image.title,
        actorId: userId,
        metadata: { contributor_id: image.uploaded_by },
        description: `Asset downloaded: ${image.title}`
      });

await pool.query(
  `
  INSERT INTO notifications
(
  username,
  message,
  is_read
)
VALUES
(
  $1,
  $2,
  FALSE
)
  `,
  [
  owner.rows[0].username,
  `⬇ Someone downloaded your image "${image.title}"`
]
);

      res.json(
        updatedImage.rows[0]
      );

    } catch (err) {

      console.error(err.message);

      res.status(500).send(
        "Download count error"
      );

    }

  }
);

/* -------- DOWNLOAD ORIGINAL FILE (EPS/AI/PSD/etc) -------- */

app.get(
  "/images/:id/download-original",
  async (req, res) => {
    try {
      const authHeader = req.headers["authorization"];
      if (!authHeader) {
        return res.status(401).json("Access denied");
      }

      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);
      const userId = decoded.user;

      const { id } = req.params;

      // Get image details
      const imageResult = await pool.query(
        `SELECT id, filename, uploaded_by, status, title FROM images WHERE id = $1`,
        [id]
      );

      if (imageResult.rows.length === 0) {
        return res.status(404).json("Image not found");
      }

      const image = imageResult.rows[0];

      // Get user info to check role
      const userResult = await pool.query(
        `SELECT role FROM users WHERE id = $1`,
        [userId]
      );

      const userRole = userResult.rows[0]?.role;
      const isContributor = image.uploaded_by === userId;
      const isAdmin = userRole === 'admin';
      const isApproved = image.status === 'approved' || image.status === 'published' || image.status === 'live';

      // Permission check:
      // - Contributor can download their own files
      // - Admin can download any file
      // - Others can download only approved files
      if (!isContributor && !isAdmin && !isApproved) {
        return res.status(403).json("File not available for download");
      }

      // Resolve file path safely
      const filename = image.filename;
      const uploadsRoot = assetThumbnails.getOriginalAssetStorageRoot(filename);
      const filePath = path.resolve(uploadsRoot, filename);
      const uploadsRootResolved = path.resolve(uploadsRoot);
      const relativeToUploads = path.relative(uploadsRootResolved, filePath);

      if (!relativeToUploads || relativeToUploads.startsWith("..") || path.isAbsolute(filename)) {
        return res.status(400).send("Invalid file path");
      }

      if (!fs.existsSync(filePath)) {
        return res.status(404).send("File not found");
      }

      // Set content disposition for download
      const cleanFilename = path.basename(filePath);
      res.setHeader("Content-Disposition", `attachment; filename="${cleanFilename}"`);

      // Send file
      res.sendFile(filePath, async (downloadError) => {
        try {
          if (downloadError) {
            if (res.headersSent) {
              if (!res.destroyed) res.destroy(downloadError);
            } else {
              res.status(downloadError.statusCode || 500).send("Download error");
            }
            return;
          }

          if (!isContributor && !isAdmin) {
            try {
              const location = await resolveActualDownloadLocation(req);
              await recordActualDownloadEvent(pool, {
                userId,
                imageId: image.id,
                country: location.country || null,
                state: location.state || null,
                city: location.city || null
              });
            } catch (eventError) {
              console.error("Failed to record actual asset download", eventError);
            }
            await pool.query(
              `INSERT INTO downloads (user_id, image_id, downloaded_at, order_id)
               VALUES (
                 $1,
                 $2,
                 NOW(),
                 (
                   SELECT customer_downloads.order_id
                   FROM customer_downloads
                   JOIN orders ON orders.id = customer_downloads.order_id
                   WHERE customer_downloads.user_id = $1
                     AND customer_downloads.image_id = $2
                     AND customer_downloads.is_active = TRUE
                     AND orders.flash_sale_id IS NOT NULL
                   ORDER BY customer_downloads.created_at DESC, customer_downloads.id DESC
                   LIMIT 1
                 )
               )
               ON CONFLICT DO NOTHING`,
              [userId, image.id]
            );
            await pool.query(
              `UPDATE images SET downloads = COALESCE(downloads, 0) + 1 WHERE id = $1`,
              [image.id]
            );
          }
          await createAssetNotifications(pool, {
            userIds: [userId, image.uploaded_by],
            eventType: 'ASSET_DOWNLOADED',
            assetTitle: image.title,
            ownerId: image.uploaded_by,
            actorId: userId
          });
        } catch (callbackError) {
          console.error("Asset download completion failed", callbackError);
        }
      });

    } catch (err) {
      console.error(err.message);
      res.status(500).send("Download error");
    }
  }
);

app.get(
  "/images/:id/download-thumbnail",
  async (req, res) => {
    try {
      const authHeader = req.headers["authorization"];
      if (!authHeader) {
        return res.status(401).json("Access denied");
      }

      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);
      const userId = decoded.user;
      const { id } = req.params;

      const imageResult = await pool.query(
        `SELECT i.id, i.filename, i.thumbnail_url, i.uploaded_by, i.status,
                t.thumbnail_path, t.status AS generated_thumbnail_status, t.format
         FROM images i
         LEFT JOIN asset_thumbnail_metadata t ON t.asset_id = i.id
         WHERE i.id = $1`,
        [id]
      );

      if (imageResult.rows.length === 0) {
        return res.status(404).json("Image not found");
      }

      const image = imageResult.rows[0];
      const userResult = await pool.query(`SELECT role FROM users WHERE id = $1`, [userId]);
      const userRole = userResult.rows[0]?.role;
      const isContributor = image.uploaded_by === userId;
      const isAdmin = userRole === 'admin';
      const isApproved = image.status === 'approved' || image.status === 'published' || image.status === 'live';

      if (!isContributor && !isAdmin && !isApproved) {
        return res.status(403).json("Thumbnail not available for download");
      }

      if (shouldProxyRemoteThumbnail()) {
        return proxyRemoteThumbnail({
          req,
          res,
          assetId: image.id,
          authorization: isApproved ? null : authHeader,
          cacheControl: "private, no-store",
          contentDisposition: `attachment; filename="thumbnail-${image.id}.webp"`,
        });
      }

      if (image.generated_thumbnail_status === "READY" && image.thumbnail_path) {
        const thumbnailRoot = assetThumbnails.getThumbnailStorageRoot(image.thumbnail_path);
        let thumbnailFilePath;
        try {
          thumbnailFilePath = assetThumbnails.getThumbnailFilePath(
            image.id,
            thumbnailRoot,
            image.thumbnail_path
          );
        } catch (error) {
          console.error(`Invalid generated thumbnail path for asset ${image.id}: ${error.message}`);
          return res.status(404).json("Thumbnail not available");
        }

        const thumbnailStats = await fs.promises.lstat(thumbnailFilePath).catch((error) => {
          if (["ENOENT", "ENOTDIR"].includes(error.code)) return null;
          throw error;
        });
        if (
          thumbnailStats?.isFile() &&
          !thumbnailStats.isSymbolicLink() &&
          image.format === "webp" &&
          await assetThumbnails.isThumbnailPathInsideRoot(thumbnailFilePath, thumbnailRoot) &&
          await assetThumbnails.isValidThumbnailFile(thumbnailFilePath)
        ) {
          res.setHeader("Content-Type", "image/webp");
          res.setHeader("Content-Disposition", `attachment; filename="${path.basename(thumbnailFilePath)}"`);
          return streamImageFile(req, res, thumbnailFilePath, { bypassProcessing: true });
        }

        return res.status(404).json("Thumbnail not available");
      }

      if (!image.thumbnail_url) {
        return res.status(404).json("Thumbnail not available");
      }

      let sourcePath = "";
      let candidate = String(image.thumbnail_url).trim();

      try {
        candidate = decodeURIComponent(candidate);
      } catch (err) {
        // leave as-is when already decoded
      }

      const fileMatch = candidate.match(/[?&]file=([^&]+)/i);
      if (fileMatch && fileMatch[1]) {
        sourcePath = fileMatch[1];
      } else {
        sourcePath = candidate
          .replace(/^https?:\/\/[^/]+/i, "")
          .replace(/^\/+/, "")
          .replace(/^api\/files\/+/, "")
          .replace(/^uploads[\\/]+/, "")
          .replace(/^api\/thumbnail[\\/]+/, "")
          .replace(/^file=/i, "");
      }

      sourcePath = String(sourcePath || "")
        .replace(/^\/+/, "")
        .replace(/^uploads[\\/]+/, "")
        .replace(/^api\/files\/+/, "")
        .replace(/\\/g, "/");

      try {
        sourcePath = decodeURIComponent(sourcePath);
      } catch (err) {
        // leave as-is when already decoded
      }

      if (!sourcePath) {
        return res.status(404).json("Thumbnail file reference missing");
      }

      const uploadsRoot = assetThumbnails.getOriginalAssetStorageRoot(sourcePath);
      const thumbnailFilePath = path.resolve(uploadsRoot, sourcePath);
      const uploadsRootResolved = uploadsRoot;
      const relativeToUploads = path.relative(uploadsRootResolved, thumbnailFilePath);

      if (!relativeToUploads || relativeToUploads.startsWith("..") || path.isAbsolute(sourcePath)) {
        return res.status(400).send("Invalid thumbnail path");
      }

      if (!fs.existsSync(thumbnailFilePath)) {
        return res.status(404).json("Thumbnail file not found");
      }

      res.setHeader("Content-Disposition", `attachment; filename="${path.basename(thumbnailFilePath)}"`);
      return streamImageFile(req, res, thumbnailFilePath, { bypassProcessing: true });
    } catch (err) {
      console.error("thumbnail download failed", err.message || err);
      res.status(500).send("Download error");
    }
  }
);

/* ---------------- DELETE IMAGE ---------------- */

async function handleLocalAssetDeletion(req, res) {
  try {
    const result = await deleteAssetCompletely(
      req.params.id,
      req.user.id,
      { pool, assetThumbnails, thumbnailQueue }
    );
    if (result.notFound) return res.status(404).json({ error: "Image not found." });
    try {
      await assetThumbnails.deleteContributorUploadFolderIfUnused(result.asset.uploaded_by);
    } catch (cleanupError) {
      console.error(
        `Failed to remove empty upload folder for contributor ${result.asset.uploaded_by}:`,
        cleanupError
      );
    }
    await createAssetNotifications(pool, {
      userIds: [result.asset.uploaded_by],
      eventType: 'ASSET_DELETED',
      assetTitle: result.asset.title,
      ownerId: result.asset.uploaded_by
    });
    if (result.cleanupPending) {
      return res.status(202).json({
        error: "Asset deletion completed; file cleanup remains queued for recovery.",
        deleted: true,
        cleanup_pending: true,
      });
    }
    return res.json("Image deleted successfully");
  } catch (err) {
    console.error(err);
    return res.status(err.statusCode || 500).json({
      error: err.statusCode ? err.message : "Delete failed because asset cleanup could not be completed."
    });
  }
}

app.delete(
  "/images/:id",
  (req, res, next) => authenticateToken(req, res, next),
  handleLocalAssetDeletion
);

/* ---------------- UPDATE IMAGE ---------------- */

app.put(
  "/images/:id",
  (req, res, next) => authenticateToken(req, res, next),
  async (req, res) => {

    try {

      const { id } = req.params;

      const {
        title,
        category,
        collection,
        keywords,
        description,
        type,
        status
      } = req.body;

      const nextStatus = status && String(status).trim() ? String(status).trim().toLowerCase() : null;

      const imageResult = await pool.query(
        `SELECT id, uploaded_by, status FROM images WHERE id = $1`,
        [id]
      );
      const image = imageResult.rows[0];
      if (!image) return res.status(404).json("Image not found");

      const requesterResult = await pool.query(
        `SELECT role FROM users WHERE id = $1`,
        [req.user.id]
      );
      const requesterRole = String(requesterResult.rows[0]?.role || "").toLowerCase();
      const requesterIsAdmin = requesterRole === "admin";
      const requesterIsOwner = Number(image.uploaded_by) === Number(req.user.id);
      if (!requesterIsAdmin && !requesterIsOwner) {
        return res.status(404).json("Image not found");
      }

      if (!requesterIsAdmin) {
        const currentStatus = String(image.status || "").toLowerCase();
        const isDraft = ["not_submitted", "draft"].includes(currentStatus);
        const isExistingPortfolioEdit = currentStatus === "approved" && nextStatus === "pending";
        if (!isDraft && !isExistingPortfolioEdit) {
          return res.status(403).json("Contributors can edit only not-submitted assets.");
        }
        if (isDraft && nextStatus) {
          return res.status(403).json("Use the submit action to change an asset's review status.");
        }
        if (isDraft && (!title?.trim() || !category?.trim() || !collection?.trim() || !keywords?.trim())) {
          return res.status(400).json("Title, category, collection, and keywords are required.");
        }
      }

      const updatedImage = await pool.query(
        `
        UPDATE images
        SET title = $1,
            category = $2,
            collection = $3,
            keywords = $4,
            description = $5,
            type = $6,
            status = COALESCE($8::text, status)
        WHERE id = $7
        RETURNING *
        `,
        [
          title,
          category,
          collection,
          keywords,
          description,
          type,
          id,
          requesterIsAdmin ? nextStatus : (nextStatus === "pending" ? nextStatus : null)
        ]
      );

      if (updatedImage.rows[0]) {
        await createAssetNotifications(pool, {
          userIds: [updatedImage.rows[0].uploaded_by],
          eventType: 'ASSET_UPDATED',
          assetTitle: updatedImage.rows[0].title,
          ownerId: updatedImage.rows[0].uploaded_by
        });
      }

      res.json(
        updatedImage.rows[0]
      );

    } catch (err) {

      console.error(err.message);

      res.status(500).send(
        "Update error"
      );

    }

  }
);

app.post(
  "/images/:id/thumbnail",
  upload.single("thumbnail"),
  async (req, res) => {
    let stagedOptionalPreviewPath = null;
    let previewJobQueued = false;
    try {
      const authHeader = req.headers["authorization"];
      if (!authHeader) {
        return res.status(401).json("Access denied");
      }

      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);
      const { id } = req.params;

      const imageResult = await pool.query(
        `SELECT id, filename, uploaded_by FROM images WHERE id = $1`,
        [id]
      );

      if (imageResult.rows.length === 0) {
        return res.status(404).json("Image not found");
      }

      const image = imageResult.rows[0];
      const userResult = await pool.query(`SELECT role FROM users WHERE id = $1`, [decoded.user]);
      const isOwner = Number(image.uploaded_by) === Number(decoded.user);
      const isAdmin = userResult.rows[0]?.role === "admin";

      if (!isOwner && !isAdmin) {
        return res.status(403).json("Access denied");
      }

      if (!req.file) {
        return res.status(400).json("No thumbnail uploaded");
      }

      try {
        stagedOptionalPreviewPath = await assetThumbnails.stageOptionalThumbnail(req.file.path);
      } catch (error) {
        await fs.promises.unlink(req.file.path).catch((cleanupError) => {
          if (cleanupError.code !== "ENOENT") {
            console.error("Failed to remove invalid manual thumbnail input:", cleanupError.message);
          }
        });
        return res.status(400).json({ error: `Invalid thumbnail image: ${error.message}` });
      }

      const jobId = await thumbnailQueue.queueAssetThumbnailJob(id, decoded.user, {
        force: true,
        previewPath: stagedOptionalPreviewPath,
      });
      previewJobQueued = true;
      await pool.query(
        `UPDATE images SET thumbnail_status = 'PROCESSING', thumbnail_error = NULL WHERE id = $1`,
        [id]
      );
      await fs.promises.unlink(req.file.path).catch((error) => {
        if (error.code !== "ENOENT") console.error(`Failed to remove manual thumbnail upload for asset ${id}:`, error.message);
      });
      return res.status(202).json({
        id: image.id,
        thumbnail_status: "PROCESSING",
        thumbnail_job_id: jobId,
        message: "Thumbnail generation queued from the original asset.",
      });
    } catch (err) {
      if (!previewJobQueued) {
        await assetThumbnails.removeStagedOptionalThumbnail(stagedOptionalPreviewPath).catch((cleanupError) => {
          console.error("Failed to remove staged manual thumbnail input:", cleanupError.message);
        });
      }
      if (req.file?.path) {
        await fs.promises.unlink(req.file.path).catch((cleanupError) => {
          if (cleanupError.code !== "ENOENT") {
            console.error("Failed to remove rejected manual thumbnail upload:", cleanupError.message);
          }
        });
      }
      console.error("Thumbnail update error", err);
      res.status(500).json(err.message || "Thumbnail update failed");
    }
  }
);

const authenticateToken = async (
  req,
  res,
  next
) => {

  let token = null;
  const authHeader = req.headers["authorization"];

  if (authHeader) {
    token = authHeader.split(" ")[1];
  } else if (req.cookies && req.cookies.authToken) {
    // Fallback to cookie if Authorization header is missing
    token = req.cookies.authToken;
  }

  if (!token) {
    return res.status(401).json("Access denied");
  }

  try {

    const decoded = verifyJwtToken(token);

    if (!decoded.sid) {
      return res.status(401).json("Session expired. Please log in again.");
    }

    const sessionResult = await pool.query(
      `SELECT last_activity_at FROM auth_sessions
       WHERE session_id = $1 AND user_id = $2`,
      [decoded.sid, decoded.user]
    );

    if (sessionResult.rows.length === 0) {
      return res.status(401).json("Session expired. Please log in again.");
    }

    const lastActivity = sessionResult.rows[0].last_activity_at;
    if (isInactivityExpired(lastActivity)) {
      await pool.query("DELETE FROM auth_sessions WHERE session_id = $1", [decoded.sid]);
      return res.status(401).json("Session expired. Please log in again.");
    }

    const userResult = await pool.query(
      "SELECT status, role FROM users WHERE id = $1",
      [decoded.user]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json(
        "Invalid token"
      );
    }

    const userStatus = String(userResult.rows[0].status || "").trim().toLowerCase();

    if (userStatus === "blocked") {
      return res.status(403).json(
        "Your account has been blocked. Please contact support."
      );
    }

    if (loginSecurity.isEligibleRole(userResult.rows[0].role)) {
      const securityResult = await pool.query(
        "SELECT stage, lock_until FROM login_security_state WHERE user_id = $1",
        [decoded.user]
      );
      const securityState = securityResult.rows[0];
      // Allow the owner to read this harmless status even while other routes are login-locked.
      const isLoginSecurityStatusRequest = req.path === "/login/security-monitoring";
      if (!isLoginSecurityStatusRequest && (securityState?.stage === "permanent"
        || (["locked_30m", "locked_7d"].includes(securityState?.stage)
          && loginSecurity.getLockRemainingMs(securityState) > 0))) {
        return res.status(423).json({
          code: securityState.stage === "permanent" ? "LOGIN_PERMANENTLY_BLOCKED" : "LOGIN_TEMPORARILY_BLOCKED",
          stage: securityState.stage,
          lockUntil: securityState.lock_until || null,
          message: "This account is currently locked from login.",
        });
      }
    }

    req.user = {
      id: decoded.user,
      sessionId: decoded.sid,
      lastActivityAt: lastActivity,
      status: userStatus,
      role: userResult.rows[0].role,
    };

    next();

  } catch (err) {

    return res.status(403).json(
      "Invalid token"
    );

  }

};

app.post("/login/location", authenticateToken, async (req, res) => {
  const browserLocation = req.body?.browserLocation;
  if (!loginSecurity.isValidBrowserLocation(browserLocation)) {
    return res.status(400).json({ error: "A valid browser location is required." });
  }
  if (!req.user?.sessionId) {
    return res.status(401).json({ error: "Login session is unavailable." });
  }

  const accuracy = browserLocation.accuracy == null ? null : Number(browserLocation.accuracy);
  if (accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0)) {
    return res.status(400).json({ error: "Browser location accuracy is invalid." });
  }

  try {
    await pool.query(
      `INSERT INTO login_location_events
         (session_id, user_id, latitude, longitude, accuracy, captured_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (session_id) DO UPDATE
       SET latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           accuracy = EXCLUDED.accuracy,
           captured_at = NOW()`,
      [
        req.user.sessionId,
        req.user.id,
        Number(browserLocation.latitude),
        Number(browserLocation.longitude),
        accuracy,
      ]
    );
    return res.json({ success: true });
  } catch (error) {
    console.error("Could not save browser location for login:", error);
    return res.status(500).json({ error: "Could not save browser location." });
  }
});

const authorizeAssetOwnerOrAdmin = async (req, res, image) => {
  if (!image) return false;
  const status = String(image.status || "").trim().toLowerCase();
  if (["approved", "published", "live"].includes(status)) return true;

  if (!req.user?.id) {
    await authenticateToken(req, res, () => {});
    if (res.headersSent) return false;
  }

  const userResult = await pool.query(
    `SELECT role FROM users WHERE id = $1`,
    [req.user.id]
  );
  const isOwner = Number(image.uploaded_by) === Number(req.user.id);
  const isAdmin = String(userResult.rows[0]?.role || "").toLowerCase() === "admin";
  return isOwner || isAdmin;
};

app.post("/session/activity", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE auth_sessions
       SET last_activity_at = NOW()
       WHERE session_id = $1 AND user_id = $2
       RETURNING last_activity_at`,
      [req.user.sessionId, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(401).json("Session expired. Please log in again.");
    }

    return res.json({ lastActivityAt: result.rows[0].last_activity_at });
  } catch (error) {
    console.error("Could not update authentication activity:", error.message || error);
    return res.status(500).json({ error: "Could not update session activity." });
  }
});

// GET /me - Check auth status and return current user info
// Can restore session from httpOnly cookie or Authorization header
app.get('/me', authenticateToken, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const result = await pool.query(
      `SELECT id, username, email, role, full_name, credits, custom_permissions 
       FROM users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
      credits: user.credits,
      customPermissions: user.custom_permissions,
      lastActivityAt: req.user.lastActivityAt,
    });
  } catch (err) {
    console.error('Failed to fetch user:', err.message || err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

app.get("/login/security-monitoring", authenticateToken, async (req, res) => {
  try {
    if (!loginSecurity.isEligibleRole(req.user?.role)) {
      return res.json({ active: false, monitoringUntil: null });
    }

    const result = await pool.query(
      "SELECT cycle_started_at FROM login_security_state WHERE user_id = $1",
      [req.user.id]
    );
    return res.json(loginSecurity.getMonitoringStatus(result.rows[0]));
  } catch (error) {
    console.error("Failed to fetch login monitoring status:", error.message || error);
    return res.status(500).json({ error: "Failed to fetch login monitoring status." });
  }
});

app.get('/subscription-status', authenticateToken, async (req, res) => {
  try {
    const subscriptionEntitlement = await getSubscriptionDownloadEntitlement(req.user.id);
    if (subscriptionEntitlement) {
      const subscription = subscriptionEntitlement.subscription;
      const { limit, used = 0, unlimited } = subscriptionEntitlement;
      const remaining = unlimited ? null : limit - used;
      return res.json({ active: true, canPurchase: unlimited || remaining > 0, plan: subscription.base_plan, duration: subscription.custom_duration, startDate: subscription.custom_start_date, endDate: subscription.custom_end_date, limit: unlimited ? null : limit, used, remaining });
    }
    const subscriptionResult = await pool.query(
      `SELECT id, base_plan, custom_duration, custom_start_date, custom_end_date, custom_permissions, status
       FROM custom_subscriptions
       WHERE customer_id = $1
         AND status IN ('active', 'pending')
         AND (custom_start_date IS NULL OR custom_start_date <= CURRENT_DATE)
         AND (custom_end_date IS NULL OR custom_end_date >= CURRENT_DATE)
      ORDER BY created_at ASC, id ASC
       LIMIT 1`,
      [req.user.id]
    );
    const subscription = subscriptionResult.rows[0];
    if (!subscription) return res.json({ active: false, status: null, canPurchase: true });
    if (subscription.status !== 'active') return res.json({ active: false, status: subscription.status, canPurchase: true, plan: subscription.base_plan, duration: subscription.custom_duration, startDate: subscription.custom_start_date, endDate: subscription.custom_end_date, limit: Number(subscription.custom_permissions?.download_limit || 0), used: 0, remaining: Number(subscription.custom_permissions?.download_limit || 0) });

    return res.json({ active: false, status: subscription.status, canPurchase: true, plan: subscription.base_plan, duration: subscription.custom_duration, startDate: subscription.custom_start_date, endDate: subscription.custom_end_date, limit: Number(subscription.custom_permissions?.download_limit || 0), used: 0, remaining: Number(subscription.custom_permissions?.download_limit || 0) });
  } catch (err) {
    console.error('Failed to load subscription status', err);
    res.status(500).json({ error: 'Failed to load subscription status' });
  }
});

app.get('/subscription-history', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
            `SELECT id, base_plan, custom_duration, custom_start_date, custom_end_date,
              status, admin_notes, activity_log, created_at, updated_at
       FROM custom_subscriptions
       WHERE customer_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Failed to load subscription history', err);
    res.status(500).json({ error: 'Failed to load subscription history' });
  }
});

app.get("/checkout/available-coupons", authenticateToken, async (req, res) => {
  try {
    const userResult = await pool.query("SELECT email FROM users WHERE id = $1", [req.user.id]);
    const email = String(userResult.rows[0]?.email || "").trim().toLowerCase();
    const firstOrderCoupon = await getAvailableFirstOrderCoupon(req.user.id);
    const coupons = await pool.query(
      `SELECT id, name, code, coupon_type, discount_type, discount_value, start_at::text AS start_at, end_at::text AS end_at
       FROM coupon_codes
       WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'active'
         AND (start_at IS NULL OR start_at <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
         AND (end_at IS NULL OR end_at > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
         AND (
           LOWER(BTRIM(COALESCE(coupon_type, ''))) = 'manual'
           OR (
             LOWER(BTRIM(COALESCE(coupon_type, ''))) = 'auto'
             AND (
               COALESCE(metadata->>'restricted_user_id', '') = $1
               OR (
                 COALESCE(metadata->>'restricted_user_id', '') = ''
                 AND $2 <> ''
                 AND LOWER(BTRIM(COALESCE(metadata->>'delivery_email', ''))) = $2
               )
             )
           )
           OR (
             LOWER(BTRIM(COALESCE(coupon_type, ''))) = 'first_order'
             AND id = $3::integer
           )
         )
         AND (
           COALESCE(usage_limit, 0) <= 0
           OR (SELECT COUNT(*) FROM coupon_redemptions WHERE coupon_id = coupon_codes.id AND user_id = $1::integer) < usage_limit
         )
       ORDER BY created_at DESC, id DESC`,
      [String(req.user.id), email, firstOrderCoupon?.id || null]
    );
    res.json(coupons.rows);
  } catch (error) {
    console.error("Failed to load available coupons", error);
    res.status(500).json({ error: "Failed to load available coupons" });
  }
});

app.get("/checkout/active-flash-sales", async (req, res) => {
  try {
    await syncFlashSaleStatuses();
    const [sales, categories, collections] = await Promise.all([
      pool.query(
        `SELECT id, name, discount_rule, status, start_date::text AS start_date,
                end_date::text AS end_date, featured_placement, metadata
         FROM flash_sales
         WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'running'
           AND (start_date IS NULL OR start_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
           AND (end_date IS NULL OR end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
         ORDER BY created_at DESC, id DESC`
      ),
      pool.query("SELECT id, name FROM categories ORDER BY name"),
      pool.query("SELECT id, name FROM collections ORDER BY name")
    ]);
    res.json({
      sales: sales.rows,
      categories: categories.rows,
      collections: collections.rows
    });
  } catch (error) {
    console.error("Failed to load active Flash Sales", error);
    res.status(500).json({ error: "Failed to load active Flash Sales" });
  }
});

app.get("/checkout/active-bundle-discounts", async (req, res) => {
  try {
    const offers = await pool.query(
      `SELECT id, name, status, metadata
       FROM bundle_offers
       WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'active'
       ORDER BY created_at DESC, id DESC`
    );
    const activeOffers = offers.rows.flatMap((offer) => {
      const metadata = typeof offer.metadata === "string" ? JSON.parse(offer.metadata) : offer.metadata || {};
      const validation = validateBundleDiscountTiers(metadata.discount_tiers);
      return validation.tiers && isBundleOfferDateActive(offer)
        ? [{
          id: offer.id,
          name: offer.name,
          status: offer.status,
          metadata: {
            discount_tiers: validation.tiers,
            start_date: metadata.start_date,
            end_date: metadata.end_date || null
          }
        }]
        : [];
    });
    res.json({ offers: activeOffers });
  } catch (error) {
    console.error("Failed to load active bundle discounts", error);
    res.status(500).json({ error: "Failed to load active bundle discounts" });
  }
});

app.get("/promotions/active-contributor-offers", authenticateToken, async (req, res) => {
  try {
    const userResult = await pool.query(
      `SELECT role, status
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );
    const user = userResult.rows[0];
    if (
      String(user?.role || "").trim().toLowerCase() !== "contributor"
      || String(user?.status || "").trim().toLowerCase() !== "active"
    ) {
      return res.status(403).json({ error: "Active contributor access is required." });
    }

    await syncContributorOfferStatuses();
    await syncContributorOfferApplicationStatuses();
    const offersResult = await pool.query(
      `SELECT campaigns.id, campaigns.name, campaigns.objective,
              campaigns.start_date::text AS start_date,
              campaigns.end_date::text AS end_date, campaigns.metadata,
              applications.status AS application_status,
              (applications.benefit_earning_id IS NOT NULL) AS benefit_approved,
              CASE campaigns.metadata->>'eligibility_requirements'
                WHEN 'uploads' THEN COALESCE(progress.upload_count, 0)::numeric
                WHEN 'downloads' THEN COALESCE(progress.download_count, 0)::numeric
                WHEN 'earnings' THEN COALESCE(progress.earnings_count, 0)::numeric
                ELSE 0::numeric
              END AS progress_count
       FROM marketing_campaigns campaigns
       LEFT JOIN contributor_offer_applications applications
         ON applications.offer_id = campaigns.id
        AND applications.contributor_id = $1
       LEFT JOIN LATERAL (
         SELECT
           (SELECT COUNT(*)::int
            FROM images
            WHERE applications.id IS NOT NULL
              AND images.uploaded_by = applications.contributor_id
              AND images.id > applications.baseline_asset_id) AS upload_count,
           (SELECT COUNT(*)::int
            FROM downloads
            JOIN images ON images.id = downloads.image_id
            WHERE applications.id IS NOT NULL
              AND images.uploaded_by = applications.contributor_id
              AND downloads.downloaded_at > applications.created_at) AS download_count,
           (SELECT COALESCE(SUM(earnings.amount), 0)::numeric
            FROM earnings
            WHERE applications.id IS NOT NULL
              AND earnings.contributor_id = applications.contributor_id
              AND earnings.status <> 'rejected'
              AND earnings.created_at > applications.created_at) AS earnings_count
       ) progress ON TRUE
       WHERE campaigns.campaign_type = 'contributor_offer'
         AND LOWER(BTRIM(COALESCE(campaigns.status, ''))) = 'active'
         AND campaigns.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
         AND (campaigns.end_date IS NULL OR campaigns.end_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
       ORDER BY campaigns.created_at DESC, campaigns.id DESC`,
      [req.user.id]
    );

    const eligibleOffers = offersResult.rows.flatMap((offer) => {
      const metadata = typeof offer.metadata === "string"
        ? JSON.parse(offer.metadata)
        : offer.metadata || {};
      const isEligible = metadata.eligibility_scope !== "selected"
        || (Array.isArray(metadata.eligible_contributor_ids)
          && metadata.eligible_contributor_ids.some((id) => Number(id) === Number(req.user.id)));
      if (!isEligible) return [];
      return [{
        id: offer.id,
        name: offer.name,
        description: offer.objective,
        start_date: offer.start_date,
        end_date: offer.end_date,
        benefit_type: metadata.benefit_type || "",
        benefit_value: metadata.benefit_value ?? null,
        eligibility_requirements: metadata.eligibility_requirements || "",
        eligibility_requirement_value: metadata.eligibility_requirement_value ?? null,
        is_applied: Boolean(offer.application_status && offer.application_status !== "withdrawn"),
        application_status: offer.application_status || null,
        progress_count: Number(offer.progress_count) || 0
      }];
    });

    return res.json({ offers: eligibleOffers });
  } catch (error) {
    console.error("Failed to load active Contributor Offers", error);
    return res.status(500).json({ error: "Failed to load active Contributor Offers." });
  }
});

app.post("/promotions/active-contributor-offers/:offerId/apply", authenticateToken, async (req, res) => {
  try {
    const userResult = await pool.query(
      `SELECT role, status
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );
    const user = userResult.rows[0];
    if (
      String(user?.role || "").trim().toLowerCase() !== "contributor"
      || String(user?.status || "").trim().toLowerCase() !== "active"
    ) {
      return res.status(403).json({ error: "Active contributor access is required." });
    }

    await syncContributorOfferStatuses();
    const offerId = Number(req.params.offerId);
    if (!Number.isInteger(offerId) || offerId <= 0) {
      return res.status(400).json({ error: "Invalid Contributor Offer." });
    }
    const offerResult = await pool.query(
      `SELECT metadata
       FROM marketing_campaigns
       WHERE id = $1
         AND campaign_type = 'contributor_offer'
         AND LOWER(BTRIM(COALESCE(status, ''))) = 'active'
         AND start_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
         AND (end_date IS NULL OR end_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)`,
      [offerId]
    );
    const offer = offerResult.rows[0];
    if (!offer) {
      return res.status(404).json({ error: "This Contributor Offer is no longer active." });
    }
    const metadata = typeof offer.metadata === "string" ? JSON.parse(offer.metadata) : offer.metadata || {};
    const isEligible = metadata.eligibility_scope !== "selected"
      || (Array.isArray(metadata.eligible_contributor_ids)
        && metadata.eligible_contributor_ids.some((id) => Number(id) === Number(req.user.id)));
    if (!isEligible) {
      return res.status(403).json({ error: "You are not eligible for this Contributor Offer." });
    }

    let applicationResult = await pool.query(
      `INSERT INTO contributor_offer_applications (offer_id, contributor_id, baseline_asset_id)
       SELECT $1, $2, COALESCE(MAX(images.id), 0)
       FROM images
       WHERE images.uploaded_by = $2
       ON CONFLICT (offer_id, contributor_id) DO UPDATE
       SET status = 'pending',
           baseline_asset_id = EXCLUDED.baseline_asset_id,
           created_at = now()
       WHERE contributor_offer_applications.status = 'withdrawn'
       RETURNING id, offer_id, contributor_id, baseline_asset_id, status, created_at`,
      [offerId, req.user.id]
    );
    const alreadyApplied = applicationResult.rows.length === 0;
    if (alreadyApplied) {
      applicationResult = await pool.query(
        `SELECT id, offer_id, contributor_id, baseline_asset_id, status, created_at
         FROM contributor_offer_applications
         WHERE offer_id = $1 AND contributor_id = $2`,
        [offerId, req.user.id]
      );
    }
    const application = applicationResult.rows[0];
    const progressResult = await pool.query(
      `SELECT COUNT(*)::int AS progress_count
       FROM images
       WHERE uploaded_by = $1 AND id > $2`,
      [req.user.id, application.baseline_asset_id]
    );
    return res.json({
      application: { ...application, progress_count: progressResult.rows[0].progress_count },
      alreadyApplied
    });
  } catch (error) {
    console.error("Failed to submit Contributor Offer application", error);
    return res.status(500).json({ error: "Failed to submit Contributor Offer application." });
  }
});

app.get("/promotions/upcoming-flash-sales", async (req, res) => {
  try {
    await syncFlashSaleStatuses();
    const sales = await pool.query(
      `SELECT id, name, discount_rule, metadata, start_date::text AS start_date
       FROM flash_sales
       WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'scheduled'
         AND start_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
       ORDER BY start_date ASC, created_at DESC, id DESC
       LIMIT 1`
    );
    res.json({ sales: sales.rows });
  } catch (error) {
    console.error("Failed to load upcoming Flash Sales", error);
    res.status(500).json({ error: "Failed to load upcoming Flash Sales" });
  }
});

app.post("/checkout/validate-coupon", authenticateToken, async (req, res) => {
  try {
    const { code, items = [] } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: "Coupon code is required" });
    }

    const normalized = String(code).trim().toUpperCase();
    const couponResult = await pool.query(
      `SELECT * FROM coupon_codes WHERE LOWER(code) = LOWER($1) LIMIT 1`,
      [normalized]
    );

    if (couponResult.rows.length === 0) {
      return res.status(404).json({ error: "Coupon not found" });
    }

    const coupon = couponResult.rows[0];
    if (String(coupon.status || '').toLowerCase() !== 'active') {
      return res.status(400).json({ error: "Coupon is not active" });
    }
    if (String(coupon.coupon_type || '').toLowerCase() === 'first_order') {
      const availableCoupon = await getAvailableFirstOrderCoupon(req.user.id);
      if (!availableCoupon || String(availableCoupon.id) !== String(coupon.id)) {
        return res.status(400).json({ error: "This First Order coupon is only available to customers placing their first order." });
      }
      if (!Array.isArray(items) || items.some((item) => item?.creditPackage || item?.subscription)) {
        return res.status(400).json({ error: "First Order coupons can only be used for asset purchases." });
      }
      const distinctAssetCount = countDistinctCouponAssets(items);
      if (distinctAssetCount > 2) {
        const removeCount = distinctAssetCount - 2;
        return res.status(400).json({
          error: `Remove ${removeCount} asset${removeCount === 1 ? '' : 's'} to apply the First Order discount. If you place this order without it, the coupon will not be available on later orders.`
        });
      }
    }
    if (!(await isCouponAssignedToUser(coupon, req.user.id))) {
      return res.status(400).json({ error: "This coupon was issued to a different customer" });
    }

    if (String(coupon.coupon_type || '').toLowerCase() !== 'first_order') {
      const today = new Date();
      const startAt = coupon.start_at ? new Date(coupon.start_at) : null;
      const endAt = coupon.end_at ? new Date(coupon.end_at) : null;
      if (startAt && startAt > today) {
        return res.status(400).json({ error: "Coupon is not available yet" });
      }
      if (endAt && endAt < today) {
        return res.status(400).json({ error: "Coupon has expired" });
      }
    }

    const usageCountResult = await pool.query(
      `SELECT COUNT(*)::int AS count FROM coupon_redemptions WHERE coupon_id = $1 AND user_id = $2`,
      [coupon.id, req.user.id]
    );
    const usageCount = Number(usageCountResult.rows[0]?.count || 0);
    const usageLimit = Number(coupon.usage_limit || 0);
    if (usageLimit > 0 && usageCount >= usageLimit) {
      return res.status(400).json({ error: "Coupon usage limit reached" });
    }

    res.json({
      coupon: {
        id: coupon.id,
        code: coupon.code,
        name: coupon.name,
        couponType: coupon.coupon_type,
        discountType: coupon.discount_type,
        discountValue: Number(coupon.discount_value || 0),
      },
      message: "Coupon applied successfully",
    });
  } catch (error) {
    console.error("Coupon validation failed", error);
    res.status(500).json({ error: "Coupon validation failed" });
  }
});

app.post("/checkout/first-order-coupon", authenticateToken, async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length || items.some((item) => item?.creditPackage || item?.subscription)) {
      return res.json({ coupon: null, eligible: false });
    }
    const coupon = await getAvailableFirstOrderCoupon(req.user.id);
    if (!coupon) return res.json({ coupon: null, eligible: false });

    const distinctAssetCount = countDistinctCouponAssets(items);
    const couponData = {
      id: coupon.id,
      code: coupon.code,
      name: coupon.name,
      couponType: coupon.coupon_type,
      discountType: coupon.discount_type,
      discountValue: Number(coupon.discount_value || 0),
    };
    if (distinctAssetCount > 2) {
      const removeCount = distinctAssetCount - 2;
      return res.json({
        coupon: couponData,
        eligible: false,
        message: `Remove ${removeCount} asset${removeCount === 1 ? '' : 's'} to apply the First Order discount. If you place this order without it, the coupon will not be available on later orders.`
      });
    }

    return res.json({ coupon: couponData, eligible: true, message: "Your First Order coupon has been applied automatically." });
  } catch (error) {
    console.error("First Order coupon lookup failed", error);
    return res.status(500).json({ error: "Unable to check First Order coupon availability" });
  }
});

app.post("/checkout/place-order", authenticateToken, async (req, res) => {
  try {
    const {
      items = [],
      billing = {},
      paymentMethod = 'development',
      couponCode = '',
      flashSaleId = null,
      flashSaleAssetIds = [],
      bundleOfferId = null,
      currency = 'USD',
      taxRate = 0.1
    } = req.body || {};
    const selectedOfferCount = [couponCode, flashSaleId, bundleOfferId]
      .filter((offerId) => offerId !== null && offerId !== undefined && String(offerId).trim() !== '')
      .length;
    if (selectedOfferCount > 1) {
      return res.status(400).json({ error: "Apply only one offer per order." });
    }
    const normalizedItems = Array.isArray(items) ? items : [];
    if (!normalizedItems.length) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    const orderLocation = await resolveOrderLocation({
      browserLocation: req.body?.browserLocation,
      billing,
      req,
    });
    if (!orderLocation) {
      return res.status(400).json({
        error: "Country, state/province, and city are required. Allow browser location or enter them manually.",
      });
    }

    const isCreditPurchase = normalizedItems.every((item) => item.creditPackage);
    if (isCreditPurchase) {
      const creditPriceResult = await pool.query('SELECT credit_prices FROM credit_price_settings ORDER BY id DESC LIMIT 1');
      const creditPrices = creditPriceResult.rows[0]?.credit_prices || { 100: 100, 200: 200, 500: 500, 1000: 1000 };
      normalizedItems.forEach((item) => {
        item.creditAmount = Number(item.creditAmount);
        item.unitPrice = Number(creditPrices[item.creditAmount] || 0);
        item.price = item.unitPrice;
      });
      if (normalizedItems.some((item) => ![100, 200, 500, 1000].includes(item.creditAmount) || item.unitPrice <= 0)) {
        return res.status(400).json({ error: "Invalid credit package" });
      }
    }

    const userResult = await pool.query(
      `SELECT id, email, username, full_name, role, COALESCE(credits, 0) AS credits FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    const user = userResult.rows[0];
    const promotionalItems = normalizedItems.filter((item) => item.promotionalBannerSlug);
    if (promotionalItems.length > 0) {
      if (!["customer", "buyer"].includes(String(user.role || "").trim().toLowerCase())) {
        return res.status(403).json({ error: "Promotional assets are only available to logged-in customers." });
      }

      const liveBanners = await loadLivePromotionalBanners();
      const requestedPromotionalAssetIds = [...new Set(promotionalItems
        .map((item) => Number(item.id))
        .filter((id) => Number.isSafeInteger(id) && id > 0))];
      const eligiblePromotionalAssets = requestedPromotionalAssetIds.length
        ? await pool.query(
          `SELECT id
           FROM images
           WHERE id = ANY($1::int[])
             AND LOWER(BTRIM(COALESCE(status, ''))) IN ('approved', 'published', 'live')`,
          [requestedPromotionalAssetIds]
        )
        : { rows: [] };
      const eligiblePromotionalAssetIds = new Set(eligiblePromotionalAssets.rows.map((asset) => Number(asset.id)));
      for (const item of promotionalItems) {
        const bannerSlug = String(item.promotionalBannerSlug || "");
        const promotionalBanner = liveBanners.find((banner) => banner.slug === bannerSlug);
        const assetId = Number(item.id);
        const metadata = promotionalBanner?.metadata || {};
        const selectedAssetIds = Array.isArray(metadata.selected_asset_ids)
          ? metadata.selected_asset_ids.map(Number)
          : [];
        if (
          !promotionalBanner
          || !Number.isSafeInteger(assetId)
          || !eligiblePromotionalAssetIds.has(assetId)
          || !selectedAssetIds.includes(assetId)
          || Number(item.quantity || 1) !== 1
        ) {
          return res.status(400).json({ error: "This asset is not eligible for the selected promotion." });
        }
        item.price = 0;
        item.unitPrice = 0;
        item.freeAsset = true;
        item.isFree = true;
      }
    }

    const subscriptionEntitlement = isCreditPurchase ? null : await getSubscriptionDownloadEntitlement(req.user.id);
    if (subscriptionEntitlement && (subscriptionEntitlement.unlimited || subscriptionEntitlement.remaining > 0)) {
      return res.status(400).json({ error: "Your active subscription is valid until its download limit is reached or the plan expires" });
    }

    const subtotal = normalizedItems.reduce((sum, item) => {
      const quantity = Math.max(1, Number(item.quantity || 1));
      const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
      return sum + unitPrice * quantity;
    }, 0);

    let flashSale = null;
    let flashSaleDiscount = 0;
    const flashSaleFreeAssetIds = new Set();
    if (flashSaleId != null) {
      if (subscriptionEntitlement || isCreditPurchase || normalizedItems.some((item) => item.subscription)) {
        return res.status(400).json({ error: "Flash Sales are not available with an active subscription or subscription purchase." });
      }

      await syncFlashSaleStatuses();
      const activeFlashSales = await pool.query(
        `SELECT id, name, discount_rule, status, start_date::text AS start_date,
                end_date::text AS end_date, featured_placement, metadata
         FROM flash_sales
         WHERE id = $1
           AND LOWER(BTRIM(COALESCE(status, ''))) = 'running'
           AND (start_date IS NULL OR start_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
           AND (end_date IS NULL OR end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
         LIMIT 1`,
        [flashSaleId]
      );
      if (!activeFlashSales.rows.length) {
        return res.status(400).json({ error: "This Flash Sale is no longer active." });
      }

      flashSale = activeFlashSales.rows[0];
      const metadata = getFlashSaleMetadata(flashSale);
      const placement = String(flashSale.featured_placement || "homepage").toLowerCase();
      const targetIds = normalizedItems
        .filter((item) => !item.creditPackage && !item.subscription && item.id != null)
        .map((item) => Number(item.id))
        .filter(Number.isInteger);
      const [assetResult, categoryResult, collectionResult] = await Promise.all([
        targetIds.length
          ? pool.query("SELECT id, category, collection, keywords FROM images WHERE id = ANY($1::int[])", [targetIds])
          : Promise.resolve({ rows: [] }),
        pool.query("SELECT id, name FROM categories"),
        pool.query("SELECT id, name FROM collections")
      ]);
      const assetDetails = new Map(assetResult.rows.map((asset) => [String(asset.id), asset]));
      const selectedCategory = categoryResult.rows.find((category) => String(category.id) === String(metadata.featured_category_id));
      const selectedCollection = collectionResult.rows.find((collection) => String(collection.id) === String(metadata.featured_collection_id));
      const saleKeywords = String(metadata.keywords || "").split(/[,\s]+/).map((word) => word.trim().toLowerCase()).filter(Boolean);
      const eligibleItems = normalizedItems.filter((item) => {
        if (item.creditPackage || item.subscription || item.freeAsset || item.isFree) return false;
        const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
        if (!Number.isFinite(unitPrice) || unitPrice <= 0) return false;
        const asset = assetDetails.get(String(item.id));
        if (!asset) return false;

        let matchesPlacement = placement === "homepage";
        if (placement === "category") {
          matchesPlacement = metadata.featured_category_id === "all"
            ? Boolean(String(asset.category || "").trim())
            : String(asset.category || "").trim().toLowerCase() === String(selectedCategory?.name || "").trim().toLowerCase();
        } else if (placement === "collection") {
          matchesPlacement = metadata.featured_collection_id === "all"
            ? Boolean(String(asset.collection || "").trim())
            : String(asset.collection || "").trim().toLowerCase() === String(selectedCollection?.name || "").trim().toLowerCase();
        }
        if (!matchesPlacement) return false;
        if (!saleKeywords.length) return true;
        const assetKeywords = new Set(String(asset.keywords || "").split(/[,\s]+/).map((word) => word.trim().toLowerCase()).filter(Boolean));
        return saleKeywords.some((keyword) => assetKeywords.has(keyword));
      });

      const rule = String(flashSale.discount_rule || "").toLowerCase();
      if (rule === "percentage") {
        const percentage = Number(metadata.discount_value);
        if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) {
          return res.status(400).json({ error: "This Flash Sale has an invalid percentage discount." });
        }
        const eligibleSubtotal = eligibleItems.reduce(
          (sum, item) => sum + Number(item.unitPrice ?? item.price ?? 0) * Math.max(1, Number(item.quantity || 1)),
          0
        );
        flashSaleDiscount = Number((eligibleSubtotal * percentage / 100).toFixed(2));
      } else if (rule === "fixed_amount") {
        const amount = Number(metadata.discount_value);
        if (!Number.isFinite(amount) || amount <= 0) {
          return res.status(400).json({ error: "This Flash Sale has an invalid fixed-amount discount." });
        }
        const eligibleSubtotal = eligibleItems.reduce(
          (sum, item) => sum + Number(item.unitPrice ?? item.price ?? 0) * Math.max(1, Number(item.quantity || 1)),
          0
        );
        flashSaleDiscount = Number(Math.min(eligibleSubtotal, amount).toFixed(2));
      } else {
        const requiredCount = getFlashSaleRequiredAssetCount(rule);
        if (!requiredCount) {
          return res.status(400).json({ error: "This Flash Sale has an unsupported discount rule." });
        }
        const selectedIds = [...new Set((Array.isArray(flashSaleAssetIds) ? flashSaleAssetIds : []).map(String))];
        if (selectedIds.length !== requiredCount) {
          return res.status(400).json({ error: `Select exactly ${requiredCount} eligible assets for this Flash Sale.` });
        }
        const selectedItems = eligibleItems.filter((item) => selectedIds.includes(String(item.id)));
        if (selectedItems.length !== requiredCount) {
          return res.status(400).json({ error: "The selected assets are not eligible for this Flash Sale." });
        }
        if (selectedItems.some((item) => Math.max(1, Number(item.quantity || 1)) !== 1)) {
          return res.status(400).json({ error: "BOGO Flash Sales require one of each selected asset." });
        }
        const selectedPrices = selectedItems.map((item) => Number(item.unitPrice ?? item.price ?? 0));
        const highestPrice = Math.max(...selectedPrices);
        flashSaleDiscount = Number(Math.max(0, selectedPrices.reduce((sum, price) => sum + price, 0) - highestPrice).toFixed(2));
        const highestPriceIndex = selectedPrices.indexOf(highestPrice);
        selectedItems.forEach((item, index) => {
          if (index !== highestPriceIndex) flashSaleFreeAssetIds.add(String(item.id));
        });
      }

      if (flashSaleDiscount <= 0) {
        return res.status(400).json({ error: "This Flash Sale does not apply to the current cart." });
      }
    }

    let coupon = null;
    let discount = 0;
    let selectedCouponCode = String(couponCode || '').trim();
    const distinctAssetCount = countDistinctCouponAssets(normalizedItems);
    const hasOnlyAssetItems = normalizedItems.every((item) => !item.creditPackage && !item.subscription);
    if (!selectedCouponCode && !flashSaleId && !bundleOfferId && hasOnlyAssetItems && distinctAssetCount <= 2) {
      const firstOrderCoupon = await getAvailableFirstOrderCoupon(req.user.id);
      selectedCouponCode = firstOrderCoupon?.code || '';
    }
    if (selectedCouponCode) {
      const couponResult = await pool.query(
        `SELECT * FROM coupon_codes WHERE LOWER(code) = LOWER($1) LIMIT 1`,
        [selectedCouponCode]
      );
      if (couponResult.rows.length > 0) {
        coupon = couponResult.rows[0];
        if (String(coupon.coupon_type || '').toLowerCase() === 'first_order') {
          if (!hasOnlyAssetItems) {
            return res.status(400).json({ error: "First Order coupons can only be used for asset purchases." });
          }
          const availableCoupon = await getAvailableFirstOrderCoupon(req.user.id);
          if (!availableCoupon || String(availableCoupon.id) !== String(coupon.id)) {
            return res.status(400).json({ error: "This First Order coupon is only available to customers placing their first order." });
          }
          if (distinctAssetCount > 2) {
            const removeCount = distinctAssetCount - 2;
            return res.status(400).json({
              error: `Remove ${removeCount} asset${removeCount === 1 ? '' : 's'} to apply the First Order discount. If you place this order without it, the coupon will not be available on later orders.`
            });
          }
          if (coupon.discount_type === 'percentage') {
            discount = Math.max(0, subtotal * Number(coupon.discount_value || 0) / 100);
          } else if (['flat', 'fixed', 'fixed_amount', 'amount'].includes(String(coupon.discount_type || '').toLowerCase())) {
            discount = Math.min(subtotal, Number(coupon.discount_value || 0));
          }
        } else {
          if (!(await isCouponAssignedToUser(coupon, req.user.id))) {
            return res.status(400).json({ error: "This coupon was issued to a different customer" });
          }
          if (coupon.discount_type === 'percentage') {
            discount = Math.max(0, subtotal * Number(coupon.discount_value || 0) / 100);
          } else if (coupon.discount_type === 'flat') {
            discount = Number(coupon.discount_value || 0);
          }
        }
      }
    }

    let bundleDiscount = 0;
    let appliedBundleOfferId = null;
    if (!coupon && !flashSale && !isCreditPurchase && !normalizedItems.some((item) => item.subscription)) {
      const requestedAssetIds = [...new Set(normalizedItems
        .filter((item) => !item.creditPackage && item.id != null)
        .map((item) => Number(item.id))
        .filter((id) => Number.isInteger(id) && id > 0))];
      if (requestedAssetIds.length) {
        const [assetResult, offerResult] = await Promise.all([
          pool.query("SELECT id FROM images WHERE id = ANY($1::int[])", [requestedAssetIds]),
          pool.query(
            `SELECT id, name, status, metadata
             FROM bundle_offers
             WHERE LOWER(BTRIM(COALESCE(status, ''))) = 'active'
             ORDER BY created_at DESC, id DESC`
          )
        ]);
        const availableAssetIds = new Set(assetResult.rows.map((asset) => String(asset.id)));
        const eligibleBundleItems = normalizedItems.filter((item) => (
          !item.creditPackage
          && !item.subscription
          && item.id != null
          && availableAssetIds.has(String(Number(item.id)))
        ));
        const bundleDeal = calculateBestBundleTierDiscount(
          eligibleBundleItems,
          offerResult.rows,
          flashSaleFreeAssetIds,
          bundleOfferId
        );
        bundleDiscount = bundleDeal.discount;
        appliedBundleOfferId = bundleDiscount > 0 ? bundleDeal.offer?.id || null : null;
      }
    }

    const paymentSettings = getPaymentSettings();
    const normalizedPaymentMethod = String(paymentMethod || '').trim().toLowerCase();
    const paymentConfig = paymentSettings[normalizedPaymentMethod];
    const paymentGatewayValue = paymentConfig?.gateway || (paymentMethod === 'development' ? 'development' : paymentMethod);
    const isCreditsPayment = normalizedPaymentMethod === "gfx's credits";
    const isGooglePayPayment = normalizedPaymentMethod === 'google pay';
    const isAdminCreditRequest = normalizedPaymentMethod === 'request to admin';
    if (isGooglePayPayment) {
      const googlePayConfigured = Boolean(String(paymentSettings["google pay"]?.identifier || "").trim());
      const googlePayEnabled = (paymentSettings.enabledGateways || [])
        .some((gateway) => String(gateway).trim().toLowerCase() === "google pay");
      if (!googlePayEnabled || !googlePayConfigured) {
        return res.status(400).json({ error: "Google Pay / UPI is not currently configured or enabled." });
      }
    }
    if (isCreditPurchase && !isAdminCreditRequest) {
      return res.status(400).json({ error: 'Credit packages must be requested from an admin' });
    }
    if (!isCreditPurchase && isAdminCreditRequest) {
      return res.status(400).json({ error: 'Request to Admin is only available for credit packages' });
    }

    const couponDiscount = Math.min(subtotal, Math.max(0, Number(discount || 0)));
    const normalizedDiscount = Math.min(subtotal, Number((couponDiscount + flashSaleDiscount + bundleDiscount).toFixed(2)));
    const tax = Number(((Math.max(0, subtotal - normalizedDiscount)) * Number(taxRate || 0)).toFixed(2));
    const total = Number(Math.max(0, subtotal - normalizedDiscount + tax).toFixed(2));
    const creditsToDeduct = Math.max(0, Math.ceil(total));

    if (isCreditsPayment && Number(user.credits || 0) < creditsToDeduct) {
      return res.status(400).json({ error: `Insufficient credits. You have ${Number(user.credits || 0)} credits, but ${creditsToDeduct} are required.` });
    }

    async function generateOrderNumber() {
      const now = new Date();
      const istParts = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: '2-digit'
      }).formatToParts(now);

      const day = istParts.find((part) => part.type === 'day')?.value || '00';
      const month = istParts.find((part) => part.type === 'month')?.value || '00';
      const year = istParts.find((part) => part.type === 'year')?.value || '00';

      const datePrefix = `${day}${month}${year}`;
      const orderPrefix = `GFX${datePrefix}`;
      const prefixLike = `${orderPrefix}-%`;

      const existingRes = await pool.query(
        `SELECT order_number FROM orders WHERE order_number LIKE $1`,
        [prefixLike]
      );

      let maxSequence = 0;
      for (const row of existingRes.rows) {
        const orderNumberValue = String(row.order_number || '');
        const suffix = orderNumberValue.replace(`${orderPrefix}-`, '');
        const numericSuffix = Number.parseInt(suffix, 10);
        if (!Number.isNaN(numericSuffix) && numericSuffix > maxSequence) {
          maxSequence = numericSuffix;
        }
      }

      const nextSequence = maxSequence + 1;
      const sequencePad = String(nextSequence).padStart(2, '0');

      return `${orderPrefix}-${sequencePad}`;
    }

    const orderNumber = await generateOrderNumber();

    async function generateInvoiceNumber() {
      const now = new Date();
      const { year, month, day } = getZonedDateTimeParts(now, 'Asia/Kolkata');
      const dd = String(day).padStart(2, '0');
      const mm = String(month).padStart(2, '0');
      const yy = String(year).slice(-2);
      const dayAbbr = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(now).toUpperCase();

      const monthNames = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      const idxs = [ (month - 3 + 12) % 12, (month - 2 + 12) % 12, month - 1 ];
      const monthCode = idxs.map(i => monthNames[i][0]).join('');

      const countRes = await pool.query(`SELECT COUNT(*)::int AS c FROM invoices WHERE DATE(issued_at) = CURRENT_DATE`);
      const seq = Number(countRes.rows[0]?.c || 0) + 1;
      const seqPad = String(seq).padStart(2, '0');

      return `${dd}${mm}${yy}${dayAbbr}${monthCode}${seqPad}`;
    }

    const invoiceNumber = await generateInvoiceNumber();

    await pool.query('BEGIN');

    try {
      const transactionId = await getNextTransactionId();
        if (isCreditsPayment && creditsToDeduct > 0) {
          const creditResult = await pool.query(
            `UPDATE users SET credits = COALESCE(credits, 0) - $1 WHERE id = $2 AND COALESCE(credits, 0) >= $1 RETURNING credits`,
            [creditsToDeduct, req.user.id]
          );
          if (creditResult.rows.length === 0) {
            throw new Error('Insufficient credits');
          }
          await pool.query(
            `INSERT INTO credits_history (user_id, credits, payment_method, amount_paid, currency) VALUES ($1, $2, $3, $4, $5)`,
            [req.user.id, -creditsToDeduct, 'purchase', total, String(currency).toUpperCase()]
          );
        }

        const orderValues = [
          orderNumber,
          invoiceNumber,
          req.user.id,
          String(billing.fullName || billing.full_name || user.full_name || user.username || 'Customer').trim(),
          String(billing.phone || '').trim(),
          orderLocation.country,
          orderLocation.city,
          orderLocation.state,
          isCreditPurchase ? 'credit_purchase' : (normalizedItems.some((item) => item.subscription) ? 'subscription' : (normalizedItems.some((item) => item.freeAsset) ? 'mixed' : 'asset')),
          String(currency).toUpperCase(),
          Number(subtotal.toFixed(2)),
          Number(normalizedDiscount.toFixed(2)),
          Number(tax.toFixed(2)),
          Number(total.toFixed(2)),
          coupon ? coupon.code : null,
          paymentGatewayValue,
          paymentMethod,
          transactionId,
          total === 0 || isCreditsPayment ? 'paid' : 'pending',
          total === 0 || isCreditsPayment ? 'completed' : (isGooglePayPayment ? 'awaiting_payment' : 'pending'),
          total === 0 || isCreditsPayment ? 'available' : 'pending',
          'none',
          normalizedItems.length,
          0,
          0,
          0,
          flashSale?.id || null,
          appliedBundleOfferId,
        ];
        const orderResult = await pool.query(
          `INSERT INTO orders (
            order_number,
            invoice_number,
            customer_id,
            customer_name,
            customer_phone,
            customer_country,
            customer_city,
            customer_state,
            order_type,
            currency,
            subtotal,
            discount,
            tax,
            total_amount,
            coupon_code,
            payment_gateway,
            payment_method,
            transaction_id,
            payment_status,
            order_status,
            download_status,
            refund_status,
            assets_count,
            downloads_count,
            contributor_earnings,
            platform_commission,
            flash_sale_id,
            bundle_offer_id,
            created_at,
            updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,NOW(),NOW()) RETURNING id`,
          orderValues
        );

      const orderId = orderResult.rows[0].id;
      let contributorEarnings = 0;
      let platformCommission = 0;
      const downloadedAssets = [];

      for (const item of normalizedItems) {
        if (item.creditPackage) {
          const quantity = Math.max(1, Number(item.quantity || 1));
          const lineTotal = Number((Number(item.unitPrice) * quantity).toFixed(2));
          await pool.query(
            `INSERT INTO order_items (order_id, asset_id, title, category, license, credit_amount, quantity, unit_price, total_price, currency, download_status, created_at)
             VALUES ($1,NULL,$2,'Credits','Credit package',$3,$4,$5,$6,$7,'pending',NOW())`,
            [orderId, `${item.creditAmount} Credits`, item.creditAmount, quantity, Number(item.unitPrice), lineTotal, String(currency).toUpperCase()]
          );
          continue;
        }
        const assetId = Number(item.id);
        const quantity = Math.max(1, Number(item.quantity || 1));
        const imageResult = await pool.query(
          `SELECT i.id, i.title, i.uploaded_by, i.category, i.collection,
                  contributor.id AS contributor_id, contributor.username AS contributor_username
           FROM images i
           LEFT JOIN users contributor ON contributor.id = i.uploaded_by
           WHERE i.id = $1`,
          [assetId]
        );
        if (imageResult.rows.length === 0) {
          throw new Error(`Asset ${assetId} is unavailable`);
        }
        const image = imageResult.rows[0];
        const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
        const flashSaleFree = flashSaleFreeAssetIds.has(String(assetId));
        const orderUnitPrice = flashSaleFree ? 0 : unitPrice;
        const lineTotal = Number((orderUnitPrice * quantity).toFixed(2));
        const freeAsset = Boolean(item.freeAsset || item.isFree || unitPrice <= 0 || flashSaleFree);
        const normalizedLicense = String(item.license || 'Standard license').trim();

        const contributorId = image.contributor_id || null;
        await pool.query(
          `INSERT INTO order_items (
            order_id,
            asset_id,
            title,
            category,
            license,
            contributor_id,
            contributor_username,
            quantity,
            unit_price,
            total_price,
            currency,
            download_status,
            created_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())`,
          [orderId, assetId, image.title, image.category || item.category || null, normalizedLicense, contributorId, image.contributor_username || null, quantity, orderUnitPrice, lineTotal, String(currency).toUpperCase(), freeAsset ? 'available' : 'pending']
        );

        // Always create a customer_downloads record with secure token and 100-day expiry
        try {
          const downloadToken = crypto.randomBytes(12).toString('hex');
          await pool.query(
            `INSERT INTO customer_downloads (user_id, image_id, order_id, download_token, license, expires_at, is_active, created_at) VALUES ($1,$2,$3,$4,$5,NOW() + INTERVAL '100 days',$6,NOW())`,
            [req.user.id, assetId, orderId, downloadToken, normalizedLicense, !isGooglePayPayment]
          );
          const check = await pool.query(`SELECT COUNT(*)::int AS c FROM customer_downloads WHERE order_id = $1`, [orderId]);
          console.debug(`customer_downloads inserted for order ${orderId}, count=${check.rows[0]?.c}`);

          if (!isGooglePayPayment) {
            await pool.query(
              `INSERT INTO order_activity_logs (order_id, event, actor_role, details, ip_address, created_at)
               VALUES ($1, $2, $3, $4, $5, NOW())`,
              [
                orderId,
                'Download available',
                'customer',
                JSON.stringify({ assetId, title: image.title, userId: req.user.id }),
                req.ip || req.headers['x-forwarded-for'] || null
              ]
            );
          }
        } catch (e) {
          console.error('Failed to insert customer_downloads for order', orderId, 'asset', assetId, e && e.message ? e.message : e);
        }

        if (!freeAsset && !isGooglePayPayment) {
          await pool.query(
            `INSERT INTO downloads (user_id, image_id, downloaded_at, order_id)
             VALUES ($1,$2,NOW(),$3)
             ON CONFLICT DO NOTHING`,
            [req.user.id, assetId, orderId]
          );
          downloadedAssets.push({ id: assetId, title: image.title });
        }

        if (contributorId && !freeAsset) {
          const commissionRate = Number(item.commissionRate || 0.2);
          const contributorAmount = Number((lineTotal * commissionRate).toFixed(2));
          const unitContributorAmount = Number((contributorAmount / quantity).toFixed(2));
          let allocatedContributorAmount = 0;
          for (let saleIndex = 0; saleIndex < quantity; saleIndex += 1) {
            const saleAmount = saleIndex === quantity - 1
              ? Number((contributorAmount - allocatedContributorAmount).toFixed(2))
              : unitContributorAmount;
            allocatedContributorAmount += saleAmount;
            await pool.query(
              `INSERT INTO earnings (contributor_id, order_id, asset_id, amount, currency, commission_rate, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,'pending',NOW())`,
              [contributorId, orderId, assetId, saleAmount, String(currency).toUpperCase(), commissionRate]
            );
          }
          contributorEarnings += contributorAmount;
          platformCommission += Number((lineTotal - contributorAmount).toFixed(2));
        }
      }

      await pool.query(
        `INSERT INTO payments (order_id, amount, currency, gateway, transaction_id, status, authorization_code, response, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())`,
        [orderId, Number(total.toFixed(2)), String(currency).toUpperCase(), paymentGatewayValue, transactionId, total === 0 || isCreditsPayment ? 'paid' : 'pending', null, JSON.stringify({ mode: paymentMethod })]
      );

      await pool.query(
        `INSERT INTO payment_logs (order_id, gateway, event, payload, created_at) VALUES ($1,$2,$3,$4,NOW())`,
        [orderId, paymentGatewayValue, 'order_created', JSON.stringify({ paymentMethod, items: normalizedItems.length })]
      );

      await pool.query(
        `INSERT INTO invoices (order_id, invoice_number, customer_id, amount, currency, status, issued_at) VALUES ($1,$2,$3,$4,$5,$6,NOW())`,
        [orderId, invoiceNumber, req.user.id, Number(total.toFixed(2)), String(currency).toUpperCase(), 'issued']
      );

      if (coupon) {
        await pool.query(
          `INSERT INTO coupon_redemptions (coupon_id, user_id, amount, redeemed_at, metadata) VALUES ($1,$2,$3,NOW(),$4)`,
          [coupon.id, req.user.id, Number(couponDiscount.toFixed(2)), JSON.stringify({ orderId })]
        );
      }

      await pool.query(
        `UPDATE orders SET contributor_earnings = $1, platform_commission = $2, updated_at = NOW() WHERE id = $3`,
        [Number(contributorEarnings.toFixed(2)), Number(platformCommission.toFixed(2)), orderId]
      );

      await pool.query(
        `INSERT INTO analytics (event_type, user_id, entity_type, entity_id, amount, currency, metadata, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())`,
        ['checkout_completed', req.user.id, 'order', orderId, Number(total.toFixed(2)), String(currency).toUpperCase(), JSON.stringify({ orderNumber, paymentMethod })]
      );

      await pool.query(
        `INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1,$2,FALSE,NOW())`,
        [user.username, isCreditPurchase ? `Credit request ${orderNumber} is pending admin approval.` : `Order ${orderNumber} placed successfully for ${normalizedItems.length} asset${normalizedItems.length === 1 ? '' : 's'}.`]
      );

      await pool.query('COMMIT');

      for (const downloadedAsset of downloadedAssets) {
        await recordBusinessEvent(pool, "ASSET_DOWNLOADED", {
          userId: req.user.id,
          userRole: 'customer',
          assetId: downloadedAsset.id,
          orderId,
          description: `Asset downloaded: ${downloadedAsset.title}`
        });
      }

      await recordBusinessEvent(pool, "ORDER_CREATED", {
        userId: req.user.id,
        userRole: user.role,
        orderId,
        couponId: coupon?.id,
        description: `Order ${orderNumber} created`,
        metadata: { orderNumber, itemCount: normalizedItems.length, total: Number(total.toFixed(2)), currency: String(currency).toUpperCase() }
      });
      await recordBusinessEvent(pool, total === 0 || isCreditsPayment ? "PAYMENT_SUCCESS" : "PAYMENT_STARTED", {
        userId: req.user.id,
        userRole: user.role,
        orderId,
        description: `Payment ${total === 0 || isCreditsPayment ? "completed" : "started"} for order ${orderNumber}`,
        metadata: { amount: Number(total.toFixed(2)), currency: String(currency).toUpperCase(), gateway: paymentGatewayValue, payment_method: paymentMethod }
      });
      if (coupon) {
        await createCouponNotifications(pool, {
          userIds: [req.user.id],
          message: `Coupon "${coupon.code}" was used by the customer on order ${orderNumber}.`
        });
        await recordBusinessEvent(pool, "COUPON_USED", {
          userId: req.user.id,
          userRole: user.role,
          orderId,
          couponId: coupon.id,
          description: `Coupon ${coupon.code} used on order ${orderNumber}`
        });
      }
      if (contributorEarnings > 0) {
        await recordBusinessEvent(pool, "EARNING_CREATED", {
          userRole: "contributor",
          orderId,
          description: `Contributor earnings created for order ${orderNumber}`,
          metadata: { amount: Number(contributorEarnings.toFixed(2)), currency: String(currency).toUpperCase() }
        });
      }

      res.json({
        success: true,
        orderId,
        orderNumber,
        invoiceNumber,
        total: Number(total.toFixed(2)),
        currency: String(currency).toUpperCase(),
        message: 'Order placed successfully',
      });
    } catch (innerError) {
      await pool.query('ROLLBACK');
      throw innerError;
    }
  } catch (error) {
    console.error('Checkout failed', error);
    res.status(500).json({ error: error.message || 'Checkout failed' });
  }
});

app.post("/checkout/order-location", authenticateToken, async (req, res) => {
  const orderId = Number(req.body?.orderId);
  const browserLocation = req.body?.browserLocation;
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: "A valid order id is required." });
  }
  if (!loginSecurity.isValidBrowserLocation(browserLocation)) {
    return res.status(400).json({ error: "A valid browser location is required." });
  }

  try {
    const resolvedLocation = await getReverseGeolocation(
      Number(browserLocation.latitude),
      Number(browserLocation.longitude)
    );
    if (!isCompleteLocation(resolvedLocation)) {
      return res.status(422).json({ error: "Browser location could not be resolved to a complete region." });
    }

    const updatedOrder = await pool.query(
      `UPDATE orders
       SET customer_country = $1,
           customer_state = $2,
           customer_city = $3,
           updated_at = NOW()
       WHERE id = $4 AND customer_id = $5
       RETURNING id`,
      [
        resolvedLocation.country,
        resolvedLocation.state,
        resolvedLocation.city,
        orderId,
        req.user.id,
      ]
    );
    if (!updatedOrder.rows.length) {
      return res.status(404).json({ error: "Order not found." });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("Could not update order browser location:", error);
    return res.status(500).json({ error: "Could not update order location." });
  }
});

const submitGooglePayPayment = async (req, res) => {
  const orderId = Number(req.body?.orderId);
  const upiId = String(req.body?.upiId || '').trim();
  const utr = String(req.body?.utr || '').trim();
  if (!Number.isInteger(orderId) || orderId <= 0) return res.status(400).json({ error: 'Invalid order id.' });
  if (!utr) return res.status(400).json({ error: 'UTR / transaction ID is required.' });
  if (!/^\d{7,64}$/.test(utr)) {
    return res.status(400).json({ error: 'Enter UTR / Transaction ID.' });
  }
  if (upiId.length > 100) return res.status(400).json({ error: 'UPI ID must be 100 characters or fewer.' });

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    transactionStarted = true;
    const orderResult = await client.query(
      `SELECT id, order_number, payment_method, payment_status
       FROM orders WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
      [orderId, req.user.id]
    );
    const order = orderResult.rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (String(order.payment_method || '').trim().toLowerCase() !== 'google pay') {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This order is not payable through Google Pay / UPI.' });
    }
    const orderPaymentStatus = String(order.payment_status || '').trim().toLowerCase();
    if (['completed', 'paid'].includes(orderPaymentStatus)) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This order has already been paid.' });
    }
    if (orderPaymentStatus === 'rejected') {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This payment was rejected. Contact support before submitting again.' });
    }
    if (orderPaymentStatus !== 'pending') {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'Only pending Google Pay orders can accept payment submissions.' });
    }

    const paymentResult = await client.query(
      `SELECT id, status, response
       FROM payments
       WHERE order_id = $1 AND LOWER(COALESCE(gateway, '')) = 'google pay'
       ORDER BY created_at DESC, id DESC
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );
    const payment = paymentResult.rows[0];
    if (!payment) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'Google Pay payment record was not found for this order.' });
    }
    const paymentStatus = String(payment.status || '').trim().toLowerCase();
    if (paymentStatus === 'paid') {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This payment has already been approved.' });
    }
    if (paymentStatus === 'rejected') {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This payment was rejected. Contact support before submitting again.' });
    }

    const existingResponse = payment.response && typeof payment.response === 'object' ? payment.response : {};
    if (existingResponse.utr || existingResponse.submittedAt) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'Payment information has already been submitted for this order.' });
    }

    await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [utr.toLowerCase()]);
    const duplicateResult = await client.query(
      `SELECT id FROM payments
       WHERE id <> $1 AND LOWER(BTRIM(COALESCE(response->>'utr', ''))) = $2
       LIMIT 1`,
      [payment.id, utr.toLowerCase()]
    );
    if (duplicateResult.rows.length) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(409).json({ error: 'This UTR / transaction ID has already been submitted for another order.' });
    }

    const submittedAt = new Date().toISOString();
    const submission = { utr, upiId, submittedAt, completionBasis: 'customer_submitted_utr' };
    await client.query(
      `UPDATE payments
       SET status = 'paid', response = COALESCE(response, '{}'::jsonb) || $1::jsonb
       WHERE id = $2`,
      [JSON.stringify(submission), payment.id]
    );
    await client.query(
      `UPDATE orders
       SET payment_status = 'paid', order_status = 'completed', download_status = 'available', updated_at = NOW()
       WHERE id = $1`,
      [orderId]
    );
    await client.query(`UPDATE order_items SET download_status = 'available' WHERE order_id = $1`, [orderId]);
    await client.query(
      `UPDATE customer_downloads SET is_active = TRUE WHERE order_id = $1 AND user_id = $2`,
      [orderId, req.user.id]
    );
    await client.query(
      `INSERT INTO downloads (user_id, image_id, downloaded_at, order_id)
       SELECT cd.user_id, cd.image_id, NOW(), cd.order_id
       FROM customer_downloads cd
       WHERE cd.order_id = $1 AND cd.user_id = $2 AND cd.is_active = TRUE
       ON CONFLICT DO NOTHING`,
      [orderId, req.user.id]
    );
    await client.query(
      `INSERT INTO order_activity_logs (order_id, event, actor_role, details, ip_address, created_at)
       VALUES ($1, $2, 'customer', $3::jsonb, $4, NOW())`,
      [orderId, 'Google Pay payment submitted and order completed', JSON.stringify(submission), req.ip || req.headers['x-forwarded-for'] || null]
    );
    await client.query(
      `INSERT INTO payment_logs (order_id, gateway, event, payload, created_at)
       VALUES ($1, 'Google Pay', $2, $3::jsonb, NOW())`,
      [orderId, 'payment_submitted_and_order_completed', JSON.stringify({ utr, submittedAt, completionBasis: 'customer_submitted_utr' })]
    );
    await client.query('COMMIT');
    transactionStarted = false;
    return res.json({
      success: true,
      orderId,
      orderNumber: order.order_number,
      paymentStatus: 'paid',
      message: 'Payment details submitted. Your order is complete and downloads are available.',
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Failed to roll back Google Pay payment submission', rollbackError);
      }
    }
    console.error('Google Pay payment submission failed', error);
    return res.status(500).json({ error: 'Unable to submit payment for verification.' });
  } finally {
    client?.release();
  }
};

app.post('/checkout/submit-google-pay-payment', authenticateToken, submitGooglePayPayment);
app.post('/checkout/confirm-google-pay', authenticateToken, submitGooglePayPayment);

app.post('/checkout/retry-with-credits', authenticateToken, async (req, res) => {
  const orderId = Number(req.body?.orderId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order id' });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const orderResult = await client.query(
      `SELECT id, order_number, customer_id, total_amount, currency, payment_status
       FROM orders
       WHERE id = $1 AND customer_id = $2
       FOR UPDATE`,
      [orderId, req.user.id]
    );
    if (!orderResult.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];
    if (['paid', 'completed'].includes(String(order.payment_status || '').trim().toLowerCase())) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This order is already paid.' });
    }
    if (String(order.payment_status || '').trim().toLowerCase() !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Only pending orders can be paid with credits.' });
    }

    const creditsRequired = Math.ceil(Number(order.total_amount || 0));
    if (!Number.isFinite(creditsRequired) || creditsRequired <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This order cannot be paid with credits.' });
    }

    const debitResult = await client.query(
      `UPDATE users
       SET credits = COALESCE(credits, 0) - $1
       WHERE id = $2 AND COALESCE(credits, 0) >= $1
       RETURNING credits`,
      [creditsRequired, req.user.id]
    );
    if (!debitResult.rows[0]) {
      const balanceResult = await client.query(
        'SELECT COALESCE(credits, 0)::int AS credits FROM users WHERE id = $1',
        [req.user.id]
      );
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Insufficient credits. This order requires ${creditsRequired} credits; your current balance is ${Number(balanceResult.rows[0]?.credits || 0)}.`,
        creditsRequired,
        availableCredits: Number(balanceResult.rows[0]?.credits || 0),
      });
    }

    const transactionId = await getNextTransactionId(client);
    await client.query(
      `INSERT INTO credits_history (user_id, credits, payment_method, transaction_id, amount_paid, currency)
       VALUES ($1, $2, 'purchase', $3, $4, $5)`,
      [req.user.id, -creditsRequired, transactionId, Number(order.total_amount), String(order.currency || 'INR').toUpperCase()]
    );
    await client.query(
      `UPDATE orders
       SET payment_status = 'paid',
           order_status = 'completed',
           download_status = 'available',
           payment_gateway = 'gfx_credits',
           payment_method = 'GFX Credits',
           transaction_id = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [transactionId, orderId]
    );
    await client.query(
      `UPDATE order_items SET download_status = 'available' WHERE order_id = $1`,
      [orderId]
    );
    await client.query(
      `UPDATE customer_downloads
       SET is_active = TRUE
       WHERE order_id = $1 AND user_id = $2`,
      [orderId, req.user.id]
    );
    await client.query(
      `INSERT INTO payments (order_id, amount, currency, gateway, transaction_id, status, response, created_at)
       VALUES ($1, $2, $3, 'gfx_credits', $4, 'paid', $5::jsonb, NOW())`,
      [
        orderId,
        Number(order.total_amount),
        String(order.currency || 'INR').toUpperCase(),
        transactionId,
        JSON.stringify({ paymentMethod: 'GFX Credits', creditsUsed: creditsRequired }),
      ]
    );
    await client.query(
      `INSERT INTO downloads (user_id, image_id, downloaded_at, order_id)
       SELECT cd.user_id, cd.image_id, NOW(), cd.order_id
       FROM customer_downloads cd
       WHERE cd.order_id = $1 AND cd.user_id = $2 AND cd.is_active = TRUE
       ON CONFLICT DO NOTHING`,
      [orderId, req.user.id]
    );
    await client.query(
      `INSERT INTO order_activity_logs (order_id, event, actor_role, details, ip_address, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [
        orderId,
        'Order paid with credits',
        'customer',
        JSON.stringify({ creditsUsed: creditsRequired, transactionId }),
        req.ip || req.headers['x-forwarded-for'] || null,
      ]
    );

    await client.query('COMMIT');
    res.json({
      success: true,
      orderId,
      orderNumber: order.order_number,
      paymentStatus: 'paid',
      creditsUsed: creditsRequired,
      remainingCredits: Number(debitResult.rows[0].credits),
      message: 'Payment completed with GFX Credits. Downloads are now available.',
    });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Credit payment retry failed', error);
    res.status(500).json({ error: 'Unable to complete credit payment' });
  } finally {
    client?.release();
  }
});

    app.get('/customer-download/:token', authenticateToken, async (req, res) => {
      try {
        const token = String(req.params.token || '').trim();
        if (!token) return res.status(400).json({ error: 'Token is required' });

        const downloadResult = await pool.query(
          `SELECT cd.*, o.payment_status, o.order_status, o.order_number,
            o.subscription_id AS subscription_id, i.filename, i.title, i.uploaded_by
           FROM customer_downloads cd
           LEFT JOIN orders o ON o.id = cd.order_id
           LEFT JOIN images i ON i.id = cd.image_id
           WHERE cd.download_token = $1
           LIMIT 1`,
          [token]
        );

        if (downloadResult.rows.length === 0) {
          return res.status(404).json({ error: 'Download not found' });
        }

        const dl = downloadResult.rows[0];
        if (Number(dl.user_id) !== Number(req.user.id)) {
          return res.status(403).json({ error: 'Access denied' });
        }

        if (!dl.is_active || (dl.expires_at && new Date(dl.expires_at) < new Date())) {
          return res.status(410).json({ error: 'Download expired or inactive' });
        }

        const paymentStatus = String(dl.payment_status || '').trim().toLowerCase();
        if (dl.order_id && !['paid', 'completed'].includes(paymentStatus)) {
          return res.status(402).json({ error: 'Payment is not confirmed. Download is unavailable.' });
        }

        if (!dl.filename) {
          return res.status(404).json({ error: 'File not available' });
        }

        const filePath = path.join(assetThumbnails.getOriginalAssetStorageRoot(dl.filename), dl.filename);
        if (!fs.existsSync(filePath)) {
          return res.status(404).json({ error: 'File missing on server' });
        }

        const fileExtension = path.extname(dl.filename);
        const actualFileBase = path.basename(dl.filename, fileExtension);
        const sanitizeFilenamePart = (value) => String(value || '')
          .trim()
          .replace(/\s+/g, '_')
          .replace(/[^a-z0-9._-]/gi, '_')
          .replace(/^\.|\.+$/g, '')
          .slice(0, 120);
        const suggestedName = [
          sanitizeFilenamePart(dl.title) || 'asset',
          sanitizeFilenamePart(actualFileBase) || 'file',
          sanitizeFilenamePart(dl.order_number) || 'order',
        ].join('_') + fileExtension;
        console.debug('Serving customer download', { token, image_id: dl.image_id, user_id: dl.user_id, filename: dl.filename, suggestedName });
        res.download(filePath, suggestedName, async (downloadError) => {
          try {
            if (downloadError) {
              console.error('Customer download stream failed', downloadError);
              if (!res.headersSent) {
                res.status(500).json({ error: 'Failed to process download' });
              } else if (!res.writableEnded && !res.destroyed) {
                res.destroy(downloadError);
              }
              return;
            }
            try {
              const location = await resolveActualDownloadLocation(req);
              await recordActualDownloadEvent(pool, {
                userId: dl.user_id,
                imageId: dl.image_id,
                orderId: dl.order_id,
                subscriptionId: dl.subscription_id,
                country: location.country || null,
                state: location.state || null,
                city: location.city || null
              });
            } catch (eventError) {
              console.error('Failed to record actual customer download', eventError);
            }
            await pool.query(
              `INSERT INTO downloads (user_id, image_id, downloaded_at, order_id) VALUES ($1, $2, NOW(), $3) ON CONFLICT DO NOTHING`,
              [dl.user_id, dl.image_id, dl.order_id]
            );
            await pool.query(
              `UPDATE images SET downloads = COALESCE(downloads, 0) + 1 WHERE id = $1`,
              [dl.image_id]
            );
            await createAssetNotifications(pool, {
              userIds: [dl.user_id, dl.uploaded_by],
              eventType: 'ASSET_DOWNLOADED',
              assetTitle: dl.title,
              ownerId: dl.uploaded_by,
              actorId: dl.user_id
            });
          } catch (callbackError) {
            console.error('Customer download completion failed', callbackError);
            if (!res.headersSent) {
              res.status(500).json({ error: 'Failed to process download' });
            } else if (!res.writableEnded && !res.destroyed) {
              res.destroy(callbackError);
            }
          }
        });
      } catch (err) {
        console.error('Download error', err);
        if (!res.headersSent) {
          res.status(err.statusCode || 500).json({ error: 'Failed to process download' });
        }
      }
    });

/* ---------------- USER PROFILE ---------------- */

app.get("/public-contributors/:username", async (req, res) => {
  try {
    const username = String(req.params.username || "").trim();
    if (!username) return res.status(400).json({ error: "Contributor username is required" });

    const contributorResult = await pool.query(
      `SELECT id, username, full_name, role, created_at
       FROM users
       WHERE LOWER(username) = LOWER($1) AND role = 'contributor'
       LIMIT 1`,
      [username]
    );
    if (contributorResult.rows.length === 0) return res.status(404).json({ error: "Contributor not found" });

    const contributor = contributorResult.rows[0];
    const assetsResult = await pool.query(
            `SELECT id, title, type, filename, thumbnail_url, thumbnail_status, thumbnail_generated_at,
              downloads, views, likes, created_at
       FROM images
       WHERE uploaded_by = $1 AND LOWER(COALESCE(status, '')) IN ('approved', 'published', 'live')
       ORDER BY created_at DESC`,
      [contributor.id]
    );

    res.json({ contributor, assets: sanitizePublicAssets(assetsResult.rows) });
  } catch (error) {
    console.error("Public contributor profile error", error);
    res.status(500).json({ error: "Unable to load contributor profile" });
  }
});

app.get("/profile", async (req, res) => {

  try {

    console.log("PROFILE ROUTE HIT");

    const authHeader =
      req.headers["authorization"];

    if (!authHeader) {

      return res.status(401).json(
        "Access denied"
      );

    }

    const token =
      authHeader.split(" ")[1];

    const decoded = verifyJwtToken(token);

    const user =
      await pool.query(

        `
        SELECT
          id,
          username,
          email,
          role,
          credits,
          created_at,
          custom_permissions,
          (
            SELECT tf.status
            FROM contributor_tax_forms tf
            WHERE tf.contributor_id = users.id
            ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
            LIMIT 1
          ) AS tax_form_status,
          (
            SELECT tf.form_type
            FROM contributor_tax_forms tf
            WHERE tf.contributor_id = users.id
            ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
            LIMIT 1
          ) AS tax_form_type,
          (
            SELECT tf.form_data
            FROM contributor_tax_forms tf
            WHERE tf.contributor_id = users.id
            ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
            LIMIT 1
          ) AS tax_form_data,
          (
            SELECT tf.submitted_at
            FROM contributor_tax_forms tf
            WHERE tf.contributor_id = users.id
            ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
            LIMIT 1
          ) AS tax_form_submitted_at
        FROM users
        WHERE id = $1
        `,

        [decoded.user]

      );

    if (
      user.rows.length === 0
    ) {

      return res.status(404).json(
        "User not found"
      );

    }

    res.json(
      user.rows[0]
    );

  } catch (err) {

    console.error(err);

    res.status(500).send(
      "Profile error"
    );

  }

});

    /* ---------------- CHANGE PASSWORD ---------------- */

    app.post(
      "/profile/change-password",
      authenticateToken,
      async (req, res) => {
        try {
          const userId = req.user.id;
          const { currentPassword, newPassword } = req.body;

          if (!currentPassword || !newPassword) {
            return res.status(400).json("Missing required fields");
          }

          const user = await pool.query(
            `
            SELECT password, username
            FROM users
            WHERE id = $1
            `,
            [userId]
          );

          if (user.rows.length === 0) {
            return res.status(404).json("User not found");
          }

          const valid = await bcrypt.compare(
            currentPassword,
            user.rows[0].password
          );

          if (!valid) {
            return res.status(401).json("Invalid current password");
          }

          const saltRounds = 10;
          const hashed = await bcrypt.hash(newPassword, saltRounds);

          await pool.query(
            `
            UPDATE users
            SET password = $1
            WHERE id = $2
            `,
            [hashed, userId]
          );

          const accountNotificationRule = (await pool.query(
            `SELECT enabled, enable_internal FROM notification_rules WHERE event_key = 'ACCOUNT_NOTIFICATION' LIMIT 1`
          )).rows[0];
          if (accountNotificationRule?.enabled !== false && accountNotificationRule?.enable_internal === true) {
            const notificationUsers = await pool.query(
              `SELECT username FROM users WHERE id = $1 OR role = 'admin'`
              , [userId]
            );
            for (const notificationUser of notificationUsers.rows) {
              await pool.query(
                `INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)`,
                [notificationUser.username, notificationUser.username === user.rows[0].username
                  ? 'Your account password was changed successfully.'
                  : `Password changed for ${user.rows[0].username}.`]
              );
            }
          }

          res.json("Password changed successfully");
        } catch (err) {
          console.error(err);
          res.status(500).send("Change password error");
        }
      }
    );

app.get(
  "/dashboard-stats",
  authenticateToken,
  async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

      const userId = req.user.id;
      console.log(
  "DASHBOARD USER ID:",
  userId
);

      const uploads = await pool.query(
        `
        SELECT COUNT(*) AS total
             , COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE) AS uploads_today
             , COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE - INTERVAL '6 days') AS uploads_last_7_days
             , COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE - INTERVAL '29 days') AS uploads_last_30_days
             , COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE - INTERVAL '364 days') AS uploads_last_365_days
        FROM images
        WHERE uploaded_by = $1
        `,
        [userId]
      );

      const downloads = await pool.query(
        `
        SELECT COALESCE(SUM(downloads),0) AS total
        FROM images
        WHERE uploaded_by = $1
        `,
        [userId]
      );

      const views = await pool.query(
        `
        SELECT COALESCE(SUM(views),0) AS total
        FROM images
        WHERE uploaded_by = $1
        `,
        [userId]
      );

      const likes = await pool.query(
        `
        SELECT COALESCE(SUM(likes),0) AS total
        FROM images
        WHERE uploaded_by = $1
        `,
        [userId]
      );

      const downloadHistory = await pool.query(
        `
        SELECT
          COUNT(*) AS total_downloads,
          COUNT(*) FILTER (WHERE d.downloaded_at >= CURRENT_DATE) AS downloads_today,
          COUNT(*) FILTER (WHERE d.downloaded_at >= CURRENT_DATE - INTERVAL '6 days') AS downloads_last_7_days,
          COUNT(*) FILTER (WHERE d.downloaded_at >= CURRENT_DATE - INTERVAL '29 days') AS downloads_last_30_days,
          COUNT(*) FILTER (WHERE d.downloaded_at >= CURRENT_DATE - INTERVAL '364 days') AS downloads_last_365_days
        FROM downloads d
        JOIN images i ON i.id = d.image_id
        WHERE i.uploaded_by = $1
        `,
        [userId]
      );

      const userInfo = await pool.query(
  `
  SELECT created_at
  FROM users
  WHERE id = $1
  `,
  [userId]
);

const uploadsCount =
  Number(
    uploads.rows[0].total
  );
const uploadWindowCounts = summarizeContributorUploadWindowCounts(uploads.rows[0]);

const downloadsCount =
  Number(
    downloadHistory.rows[0]?.total_downloads ?? downloads.rows[0].total
  );

const viewsCount =
  Number(
    views.rows[0].total
  );

const likesCount =
  Number(
    likes.rows[0].total
  );

const createdAt =
  new Date(
    userInfo.rows[0].created_at
  );

const monthsOld =
  Math.max(
    1,
    Math.floor(
      (
        new Date() -
        createdAt
      ) /
      (
        1000 *
        60 *
        60 *
        24 *
        30
      )
    )
  );

const totalContribution = uploadsCount + downloadsCount;
const normalizedViews = Math.max(1, viewsCount);
const rawScore =
  viewsCount > 0
    ? Number((totalContribution / normalizedViews).toFixed(2))
    : 0;

const reputationScore = rawScore;
const downloadHistoryRow = downloadHistory.rows[0] || {};
const downloadWindowCounts = summarizeContributorDownloadWindowCounts(downloadHistoryRow);

res.json({
  uploads: uploadsCount,
  downloads: downloadsCount,
  views: viewsCount,
  likes: likesCount,
  ...uploadWindowCounts,
  ...downloadWindowCounts,

  rawScore,
  monthsOld,
  reputationScore
});

    } catch (err) {

      console.error(err);

      res.status(500).json({
        error: "Server error"
      });

    }
  }
);
app.post("/profile/tax-form", authenticateToken, async (req, res) => {
  try {
    const formData = req.body && typeof req.body === "object" ? req.body : {};
    await pool.query(
      `
      INSERT INTO contributor_tax_forms (contributor_id, form_type, status, form_data, submitted_at, updated_at)
      VALUES ($1, $2, 'submitted', $3::jsonb, NOW(), NOW())
      ON CONFLICT (contributor_id)
      DO UPDATE SET form_type = EXCLUDED.form_type,
                    status = EXCLUDED.status,
                    form_data = EXCLUDED.form_data,
                    submitted_at = EXCLUDED.submitted_at,
                    updated_at = EXCLUDED.updated_at
      `,
      [req.user.id, String(formData.formType || "W-8BEN"), JSON.stringify(formData)]
    );
    res.json({ submitted: true, status: "submitted" });
  } catch (err) {
    console.error("Failed to save tax form", err);
    res.status(500).json({ error: "Failed to save tax form" });
  }
});

app.delete("/profile/tax-form", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM contributor_tax_forms WHERE contributor_id = $1 RETURNING contributor_id", [req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Tax form not found" });
    res.json({ deleted: true });
  } catch (err) {
    console.error("Failed to delete tax form", err);
    res.status(500).json({ error: "Failed to delete tax form" });
  }
});

app.put("/admin/tax-forms/:contributorId/status", verifyAdmin, async (req, res) => {
  try {
    const status = String(req.body?.status || "").toLowerCase();
    if (!["approved", "rejected", "expired"].includes(status)) {
      return res.status(400).json({ error: "Invalid tax form status" });
    }
    const result = await pool.query(
      `UPDATE contributor_tax_forms SET status = $1, updated_at = NOW() WHERE contributor_id = $2 RETURNING contributor_id, form_type, status, submitted_at, updated_at`,
      [status, req.params.contributorId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Tax form not found" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Failed to update tax form status", err);
    res.status(500).json({ error: "Failed to update tax form status" });
  }
});

app.post("/admin/tax-forms/:contributorId/reminder", verifyAdmin, async (req, res) => {
  try {
    const userResult = await pool.query("SELECT username, email FROM users WHERE id = $1 AND LOWER(role) = 'contributor'", [req.params.contributorId]);
    const user = userResult.rows[0];
    if (!user) return res.status(404).json({ error: "Contributor not found" });
    await pool.query(
      "INSERT INTO notifications (username, message, is_read, created_at) VALUES ($1, $2, FALSE, NOW())",
      [user.username, "Please submit or review your tax form so we can process your contributor payments."]
    );
    res.json({ sent: true });
  } catch (err) {
    console.error("Failed to send tax form reminder", err);
    res.status(500).json({ error: "Failed to send tax form reminder" });
  }
});

/* ---------------- PROFILE STATS ---------------- */

app.get(
  "/profile/stats",
  async (req, res) => {
    console.log("STATS ROUTE HIT");

const authHeader =
  req.headers["authorization"];

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const stats =
        await pool.query(

          `
          SELECT

COUNT(*) AS total_uploads,

COUNT(*) FILTER
(
  WHERE status = 'approved'
)
AS approved_images,

COUNT(*) FILTER
(
  WHERE status = 'pending'
)
AS pending_images,

COUNT(*) FILTER
(
  WHERE status = 'rejected'
)
AS rejected_images,

COALESCE(
  SUM(likes),
  0
)
AS total_likes,

COALESCE(
  SUM(views),
  0
)
AS total_views,

COALESCE(
  SUM(downloads),
  0
)
AS total_downloads,

COALESCE(
  SUM(earnings),
  0
)
AS total_earnings,

COALESCE(
  MAX(downloads),
  0
)
AS top_downloads,

COALESCE(
  MAX(views),
  0
)
AS top_views,

COALESCE(
  MAX(likes),
  0
)
AS top_likes

FROM images

WHERE uploaded_by = $1
          `,

          [decoded.user]

        );

      res.json(
        stats.rows[0]
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Stats error"
      );

    }

  }
);

/* ---------------- MY UPLOADS ---------------- */

app.get(
  "/my-uploads",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const view =
        (req.query.view || "all")
          .toString()
          .toLowerCase();

      const { query, params } = buildMyUploadsQuery(view, decoded.user);

      const images =
        await pool.query(
          query,
          params
        );

      res.json(
        images.rows
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "My uploads error"
      );

    }

  }
);
/* ---------------- ADMIN ALL IMAGES ---------------- */

app.get(
  "/admin/images",
  verifyAdmin,
  async (req, res) => {

    try {

      const images =
        await pool.query(

          `
          SELECT
            images.*,
            users.username AS contributor_username,
            thumbnail_metadata.quality AS thumbnail_quality
          FROM images
          LEFT JOIN users
            ON users.id = images.uploaded_by
          LEFT JOIN asset_thumbnail_metadata AS thumbnail_metadata
            ON thumbnail_metadata.asset_id = images.id
          ORDER BY CASE
            WHEN LOWER(COALESCE(images.status, '')) = 'approved'
              AND COALESCE(images.is_upcoming, FALSE) = TRUE
              AND images.reviewed_at IS NOT NULL
              AND images.reviewed_at <= NOW()
              AND images.upcoming_starts_at > NOW()
            THEN 0
            WHEN LOWER(COALESCE(images.status, '')) = 'approved'
              AND (images.reviewed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date =
                  (NOW() AT TIME ZONE 'Asia/Kolkata')::date
            THEN 1
            ELSE 2
          END,
          images.reviewed_at DESC NULLS LAST,
          images.created_at DESC NULLS LAST,
          images.id DESC
          `

        );

      res.json(
        images.rows
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Admin fetch error"
      );

    }

  }
);
/* ---------------- APPROVE IMAGE ---------------- */

async function recordAdminAudit(req, eventType, description, previousValue, newValue, metadata = {}) {
  const safeMetadata = { ...metadata, previous_value: previousValue ?? null, new_value: newValue ?? null };
  await recordBusinessEvent(pool, eventType, {
    userId: req.user?.id,
    userRole: 'admin',
    ipAddress: req.ip,
    description,
    metadata: safeMetadata,
  });
}

function buildAccountStatusNotificationMessage({ newStatus, action, previousStatus, username } = {}) {
  const normalizedStatus = String(newStatus || '').trim().toLowerCase();
  const normalizedAction = String(action || '').trim().toLowerCase();
  const normalizedPreviousStatus = String(previousStatus || '').trim().toLowerCase();
  const accountLabel = username ? `Account '${username}'` : 'Your account';

  if (normalizedAction === 'approve' || normalizedStatus === 'active') {
    return `${accountLabel} has been approved and activated by an administrator.`;
  }

  if (normalizedAction === 'block' || normalizedStatus === 'blocked') {
    return `${accountLabel} has been blocked by an administrator.`;
  }

  if (normalizedAction === 'deactivate' || normalizedStatus === 'inactive') {
    return `${accountLabel} has been set inactive by an administrator.`;
  }

  if (normalizedAction === 'reject' || normalizedStatus === 'rejected') {
    return `${accountLabel} has been rejected by an administrator.`;
  }

  if (normalizedAction === 'delete' || normalizedStatus === 'deleted') {
    return `${accountLabel} has been deleted by an administrator.`;
  }

  if (normalizedStatus === 'pending') {
    return `${accountLabel} status was updated by an administrator.`;
  }

  if (normalizedPreviousStatus && normalizedPreviousStatus !== normalizedStatus) {
    return `${accountLabel} status was changed from ${normalizedPreviousStatus} to ${normalizedStatus} by an administrator.`;
  }

  return `${accountLabel} status was updated by an administrator.`;
}

async function notifyUserAccountStatusChange({ targetUserId, actorId, previousStatus, newStatus, action }) {
  if (!targetUserId) return;

  const userResult = await pool.query(
    'SELECT id, username, email, role FROM users WHERE id = $1',
    [targetUserId]
  );

  const targetUser = userResult.rows[0];
  if (!targetUser?.username) return;

  const message = buildAccountStatusNotificationMessage({
    newStatus,
    action,
    previousStatus,
    username: targetUser.username,
  });
  const adminUsers = await pool.query("SELECT id, username FROM users WHERE role = 'admin' AND username IS NOT NULL");
  const recipientUsernames = [...new Set([
    targetUser.username,
    ...(adminUsers.rows.map((admin) => admin.username).filter(Boolean)),
  ])];

  for (const recipientUsername of recipientUsernames) {
    await pool.query(
      'INSERT INTO notifications (username, message, is_read) VALUES ($1, $2, FALSE)',
      [recipientUsername, message]
    );
  }

  await recordBusinessEvent(pool, 'ACCOUNT_STATUS_CHANGED', {
    userId: Number(targetUser.id),
    userRole: targetUser.role,
    email: targetUser.email,
    description: message,
    metadata: {
      actor_id: actorId || null,
      target_user_id: Number(targetUser.id),
      previous_status: previousStatus || null,
      new_status: newStatus || null,
      action: action || null,
      rule_event_key: 'account_status_changed'
    }
  });

  await createDirectMessage(pool, {
    senderId: actorId || null,
    recipientId: Number(targetUser.id),
    subject: 'Account status updated',
    body: message,
    messageType: 'SYSTEM_NOTIFICATION',
    priority: 'HIGH'
  });

  for (const admin of adminUsers.rows) {
    await createDirectMessage(pool, {
      senderId: actorId || null,
      recipientId: Number(admin.id),
      subject: 'Account status updated',
      body: message,
      messageType: 'SYSTEM_NOTIFICATION',
      priority: 'HIGH'
    });
  }
}

const moveGeneratedThumbnailFile = (currentFilename) => {
  if (!currentFilename) {
    return null;
  }

  const normalized = currentFilename.replace(/\\/g, "/");
  const assetRoot = assetThumbnails.getOriginalAssetStorageRoot(normalized);
  const assetPath = path.join(assetRoot, ...normalized.split("/"));
  const thumbnailDir = getThumbnailStorageDirectory(assetPath);
  const assetDir = path.dirname(assetPath);
  const assetExt = path.extname(assetPath);
  const assetBase = path.basename(assetPath, assetExt);
  const oldThumbPath = path.join(assetDir, `${assetBase}-thumb.jpg`);
  const newThumbPath = path.join(thumbnailDir, `${assetBase}-thumb.jpg`);

  if (!fs.existsSync(oldThumbPath)) {
    return null;
  }

  fs.mkdirSync(thumbnailDir, { recursive: true });

  if (fs.existsSync(newThumbPath)) {
    fs.unlinkSync(newThumbPath);
  }

  fs.renameSync(oldThumbPath, newThumbPath);

  const relativeThumbPath = path.relative(
    assetRoot,
    newThumbPath
  ).replace(/\\/g, "/");

  return getPublicThumbnailUrl(relativeThumbPath);
};

app.put(
  "/admin/approve/:id",
  verifyAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const assetResult = await pool.query(`SELECT filename FROM images WHERE id = $1`, [id]);
      if (!assetResult.rows[0]?.filename) return res.status(404).json("Image not found");
      const assetRoot = assetThumbnails.getOriginalAssetStorageRoot(assetResult.rows[0].filename);
      const moveResult = await moveAssetFileAndUpdate(
        pool,
        id,
        "Approved",
        assetRoot
      );
      if (moveResult.notFound) return res.status(404).json("Image not found");
      const movedThumbnailUrl = moveGeneratedThumbnailFile(moveResult.previousFilename);
      let image = moveResult.asset;
      if (movedThumbnailUrl) {
        const thumbnailUpdate = await pool.query(
          `UPDATE images SET thumbnail_url = $1 WHERE id = $2 RETURNING *`,
          [movedThumbnailUrl, id]
        );
        image = thumbnailUpdate.rows[0] || image;
      }

      await recordAdminAudit(req, 'ADMIN_ASSET_UPDATED', `Admin approved asset #${id}`, { status: moveResult.previousStatus }, { status: 'approved' }, { asset_id: Number(id), contributor_id: moveResult.asset.uploaded_by, action: 'approve' });
      await createAssetNotifications(pool, { userIds: [moveResult.asset.uploaded_by], eventType: 'ASSET_APPROVED', assetTitle: image.title, ownerId: moveResult.asset.uploaded_by, actorId: req.user.id, status: 'approved' });

      res.json(image);
    } catch (err) {
      console.error(err);
      res.status(err.statusCode || 500).send(err.statusCode ? err.message : "Approve error");
    }
  }
);
/* ---------------- REJECT IMAGE ---------------- */

app.put(
  "/admin/reject/:id",
  verifyAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const assetResult = await pool.query(`SELECT filename FROM images WHERE id = $1`, [id]);
      if (!assetResult.rows[0]?.filename) return res.status(404).json("Image not found");
      const assetRoot = assetThumbnails.getOriginalAssetStorageRoot(assetResult.rows[0].filename);
      const moveResult = await moveAssetFileAndUpdate(
        pool,
        id,
        "Rejected",
        assetRoot
      );
      if (moveResult.notFound) return res.status(404).json("Image not found");
      const movedThumbnailUrl = moveGeneratedThumbnailFile(moveResult.previousFilename);
      let image = moveResult.asset;
      if (movedThumbnailUrl) {
        const thumbnailUpdate = await pool.query(
          `UPDATE images SET thumbnail_url = $1 WHERE id = $2 RETURNING *`,
          [movedThumbnailUrl, id]
        );
        image = thumbnailUpdate.rows[0] || image;
      }

      await recordAdminAudit(req, 'ADMIN_ASSET_UPDATED', `Admin rejected asset #${id}`, { status: moveResult.previousStatus }, { status: 'rejected' }, { asset_id: Number(id), contributor_id: moveResult.asset.uploaded_by, action: 'reject' });
      await createAssetNotifications(pool, { userIds: [moveResult.asset.uploaded_by], eventType: 'ASSET_REJECTED', assetTitle: image.title, ownerId: moveResult.asset.uploaded_by, actorId: req.user.id, status: 'rejected' });

      res.json(image);
    } catch (err) {
      console.error(err);
      res.status(err.statusCode || 500).send(err.statusCode ? err.message : "Reject error");
    }
  }
);
/* ---------------- LIST PUBLIC CATEGORIES ---------------- */

app.get("/categories", async (req, res) => {
  try {
    const categories = await getCategoriesList();
    res.json(categories);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch categories");
  }
});

/* ---------------- COLLECTION MANAGEMENT ---------------- */

app.get("/collections", async (req, res) => {
  try {
    const collections = await getCollectionsList();
    res.json(collections);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch collections");
  }
});

app.get("/admin/collections", verifyAdmin, async (req, res) => {
  try {
    const collections = await getCollectionsList();
    res.json(collections);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch admin collections");
  }
});

app.post("/admin/collections", verifyAdmin, async (req, res) => {
  try {
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json("Collection name is required");
    }

    const newCollection = await pool.query(
      `
      INSERT INTO collections (name)
      VALUES ($1)
      ON CONFLICT (name) DO NOTHING
      RETURNING *
      `,
      [name.trim()]
    );

    if (newCollection.rows.length === 0) {
      return res.status(400).json("Collection already exists");
    }

    res.json(newCollection.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to add collection");
  }
});

app.put("/admin/collections/:id", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    const normalizedName = name?.trim();

    if (!normalizedName) {
      return res.status(400).json("Collection name is required");
    }

    const existingCollection = await pool.query(
      `
      SELECT id, name
      FROM collections
      WHERE id = $1
      `,
      [id]
    );

    if (existingCollection.rows.length === 0) {
      return res.status(404).json("Collection not found");
    }

    const updatedCollection = await pool.query(
      `
      UPDATE collections
      SET name = $1
      WHERE id = $2
      RETURNING *
      `,
      [normalizedName, id]
    );

    if (updatedCollection.rows.length === 0) {
      return res.status(404).json("Collection not found");
    }

    if (existingCollection.rows[0].name !== normalizedName) {
      await pool.query(
        `
        UPDATE images
        SET collection = $1
        WHERE TRIM(COALESCE(collection, '')) = $2
        `,
        [normalizedName, existingCollection.rows[0].name]
      );
    }

    res.json(updatedCollection.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to update collection");
  }
});

app.delete("/admin/collections/:id", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    const collectionResult = await pool.query(
      `
      SELECT id, name
      FROM collections
      WHERE id = $1
      `,
      [id]
    );

    if (collectionResult.rows.length === 0) {
      return res.status(404).json("Collection not found");
    }

    const collection = collectionResult.rows[0];
    const assetCheck = await pool.query(
      `
      SELECT id, title, filename
      FROM images
      WHERE TRIM(COALESCE(collection, '')) = $1
      ORDER BY id DESC
      LIMIT 10
      `,
      [collection.name]
    );

    if (assetCheck.rows.length > 0) {
      const totalAssets = await pool.query(
        `
        SELECT COUNT(*)::int AS count
        FROM images
        WHERE TRIM(COALESCE(collection, '')) = $1
        `,
        [collection.name]
      );

      return res.status(409).json({
        message: "Collection has assets assigned to it.",
        assetCount: totalAssets.rows[0].count,
        assets: assetCheck.rows
      });
    }

    const deleted = await pool.query(
      `
      DELETE FROM collections
      WHERE id = $1
      RETURNING *
      `,
      [id]
    );

    res.json(deleted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to delete collection");
  }
});

/* ---------------- ADMIN CATEGORY MANAGEMENT ---------------- */

const getIndiaUploadDay = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const calculateAdminLoyaltyPoints = (uploadDates = [], asOf = new Date()) => {
  const uploadDays = new Set(uploadDates.map(getIndiaUploadDay).filter(Boolean));
  const today = getIndiaUploadDay(asOf);
  if (!today || uploadDays.size === 0) return 0;

  const dayToNumber = (day) => {
    const [year, month, date] = day.split("-").map(Number);
    return Date.UTC(year, month - 1, date);
  };
  const firstUploadDay = Math.min(...[...uploadDays].map(dayToNumber));
  const endDay = dayToNumber(today);
  let points = 0;

  for (let cursor = firstUploadDay; cursor <= endDay; cursor += 24 * 60 * 60 * 1000) {
    const cursorDay = new Date(cursor).toISOString().slice(0, 10);
    points = Math.max(0, points + (uploadDays.has(cursorDay) ? 1 : -1));
  }

  return points;
};

app.get("/admin/users", verifyAdmin, async (req, res) => {
  try {
    const users = await pool.query(`
      SELECT
        u.id,
        u.full_name,
        u.username,
        u.email,
        u.role,
        u.identity_number,
        u.credits,
        u.status,
        u.contributor_cooling_until,
        u.deletion_requested_at,
        u.deletion_backup_status,
        u.otp_enabled,
        u.custom_permissions,
        u.created_at,
        u.last_login_at,
        login_security_state.cycle_started_at AS login_security_cycle_started_at,
        COALESCE(login_support_message_totals.support_message_count, 0)::int AS support_message_count,
        COALESCE(img.total_uploads, 0) AS total_uploads,
        COALESCE(img.total_downloads, 0) AS total_downloads,
        COALESCE(img.total_likes, 0) AS total_likes,
        COALESCE(img.total_views, 0) AS total_views,
        COALESCE(img.total_earnings, 0) AS total_earnings,
        GREATEST(
          COALESCE((
            SELECT SUM(e.amount)
            FROM earnings e
            WHERE e.contributor_id = u.id AND e.status <> 'rejected'
          ), 0) + COALESCE((
            SELECT SUM(ch.amount_paid)
            FROM credits_history ch
            WHERE ch.user_id = u.id AND ch.payment_method = 'redeem'
          ), 0) - COALESCE((
            SELECT SUM(pr.requested_credits)
            FROM payout_requests pr
            WHERE pr.contributor_id = u.id AND pr.status <> 'rejected'
          ), 0),
          0
        ) AS unpaid_earnings,
        COALESCE((
          SELECT json_agg(json_build_object(
            'order_id', oi.order_id,
            'order_number', o.order_number,
            'payment_status', o.payment_status,
            'order_status', o.order_status,
            'title', oi.title,
            'total_price', oi.total_price,
            'currency', oi.currency,
            'created_at', oi.created_at
          ) ORDER BY oi.created_at DESC)
          FROM order_items oi
          LEFT JOIN orders o ON o.id = oi.order_id
          WHERE oi.contributor_id = u.id
        ), '[]'::json) AS order_details,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', i.id,
            'title', i.title,
            'filename', i.filename,
            'status', i.status,
            'created_at', i.created_at,
            'thumbnail_url', i.thumbnail_url,
            'thumbnail_status', i.thumbnail_status,
            'thumbnail_generated_at', i.thumbnail_generated_at
          ) ORDER BY i.created_at DESC)
          FROM images i
          WHERE i.uploaded_by = u.id
        ), '[]'::json) AS asset_details,
        EXISTS (
          SELECT 1
          FROM contributor_tax_forms tf
          WHERE tf.contributor_id = u.id AND tf.status = 'submitted'
        ) AS tax_form_submitted,
        (
          SELECT tf.status
          FROM contributor_tax_forms tf
          WHERE tf.contributor_id = u.id
          ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
          LIMIT 1
        ) AS tax_form_status,
        (
          SELECT tf.form_type
          FROM contributor_tax_forms tf
          WHERE tf.contributor_id = u.id
          ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
          LIMIT 1
        ) AS tax_form_type,
        (
          SELECT tf.form_data
          FROM contributor_tax_forms tf
          WHERE tf.contributor_id = u.id
          ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
          LIMIT 1
        ) AS tax_form_data,
        (
          SELECT tf.submitted_at
          FROM contributor_tax_forms tf
          WHERE tf.contributor_id = u.id
          ORDER BY tf.updated_at DESC NULLS LAST, tf.submitted_at DESC NULLS LAST
          LIMIT 1
        ) AS tax_form_submitted_at,
        COALESCE(img.upload_dates, ARRAY[]::timestamptz[]) AS upload_dates,
        CASE
          WHEN COALESCE(img.total_views, 0) > 0
            THEN ROUND((COALESCE(img.total_uploads, 0) + COALESCE(img.total_downloads, 0))::numeric / img.total_views, 2)
          ELSE 0
        END AS reputation_score,
        COALESCE(img.approved, 0) AS approved,
        COALESCE(img.pending, 0) AS pending,
        COALESCE(img.rejected, 0) AS rejected,
        COALESCE(order_items.order_count, 0) AS orders,
        COALESCE(customer_order_stats.order_count, 0) AS customer_order_count,
        COALESCE(customer_order_stats.sales_amount, 0) AS customer_sales_amount,
        COALESCE(customer_order_stats.sales_by_currency, '[]'::jsonb) AS customer_sales_by_currency,
        COALESCE(customer_favorites.favorite_count, 0) AS favorite_count,
        COALESCE(customer_cart.cart_product_count, 0) AS cart_product_count
      FROM users u
      LEFT JOIN (
        SELECT
          uploaded_by,
          COUNT(*)::int AS total_uploads,
          COALESCE(SUM(downloads), 0)::int AS total_downloads,
          COALESCE(SUM(likes), 0)::int AS total_likes,
          COALESCE(SUM(views), 0)::int AS total_views,
          COALESCE(SUM(earnings), 0) AS total_earnings,
          ARRAY_AGG(created_at) AS upload_dates,
          COUNT(*) FILTER (WHERE LOWER(status) = 'approved')::int AS approved,
          COUNT(*) FILTER (WHERE LOWER(status) = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE LOWER(status) = 'rejected')::int AS rejected
        FROM images
        GROUP BY uploaded_by
      ) img ON img.uploaded_by = u.id
      LEFT JOIN (
        SELECT
          customer_order_totals.customer_id,
          SUM(customer_order_totals.order_count)::int AS order_count,
          COALESCE(SUM(customer_order_totals.sales_amount), 0)::numeric AS sales_amount,
          COALESCE(
            jsonb_agg(
              jsonb_build_object('currency', customer_order_totals.currency, 'amount', customer_order_totals.sales_amount)
              ORDER BY customer_order_totals.currency
            ) FILTER (WHERE customer_order_totals.sales_amount > 0),
            '[]'::jsonb
          ) AS sales_by_currency
        FROM (
          SELECT
            customer_orders.customer_id,
            UPPER(COALESCE(NULLIF(TRIM(customer_orders.currency), ''), 'USD')) AS currency,
            COUNT(*)::int AS order_count,
            COALESCE(SUM(
              CASE
                WHEN LOWER(COALESCE(customer_orders.payment_status, '')) IN ('paid', 'completed')
                  AND LOWER(COALESCE(customer_orders.order_status, '')) IN ('paid', 'completed')
                THEN GREATEST(COALESCE(customer_orders.total_amount, 0) - COALESCE(refund_totals.approved_amount, 0), 0)
                ELSE 0
              END
            ), 0)::numeric AS sales_amount
          FROM orders customer_orders
          LEFT JOIN LATERAL (
            SELECT COALESCE(SUM(refunds.amount), 0) AS approved_amount
            FROM refunds
            WHERE refunds.order_id = customer_orders.id
              AND LOWER(COALESCE(refunds.status, '')) = 'approved'
              AND UPPER(COALESCE(NULLIF(TRIM(refunds.currency), ''), 'USD')) =
                  UPPER(COALESCE(NULLIF(TRIM(customer_orders.currency), ''), 'USD'))
          ) refund_totals ON TRUE
          WHERE customer_orders.customer_id IS NOT NULL
          GROUP BY customer_orders.customer_id, UPPER(COALESCE(NULLIF(TRIM(customer_orders.currency), ''), 'USD'))
        ) customer_order_totals
        GROUP BY customer_order_totals.customer_id
      ) customer_order_stats ON customer_order_stats.customer_id = u.id
      LEFT JOIN (
        SELECT user_id, COUNT(*)::int AS favorite_count
        FROM favorites
        GROUP BY user_id
      ) customer_favorites ON customer_favorites.user_id = u.id
      LEFT JOIN (
        SELECT user_id, COUNT(*)::int AS cart_product_count
        FROM user_cart_items
        GROUP BY user_id
      ) customer_cart ON customer_cart.user_id = u.id
      LEFT JOIN (
        SELECT
          contributor_id,
          COUNT(*)::int AS order_count
        FROM order_items
        GROUP BY contributor_id
      ) order_items ON order_items.contributor_id = u.id
      LEFT JOIN login_security_state ON login_security_state.user_id = u.id
      LEFT JOIN (
        SELECT user_id, COUNT(*)::int AS support_message_count
        FROM login_security_messages
        GROUP BY user_id
      ) login_support_message_totals ON login_support_message_totals.user_id = u.id
      ORDER BY u.created_at DESC
    `);

    res.json(users.rows.map((user) => {
      const monitoring = loginSecurity.getMonitoringStatus({
        cycle_started_at: user.login_security_cycle_started_at,
      });
      return {
        ...user,
        login_monitoring_active: monitoring.active,
        login_monitoring_until: monitoring.monitoringUntil,
        support_message_count: Number(user.support_message_count || 0),
        loyalty_points: calculateAdminLoyaltyPoints(user.upload_dates),
        login_security_cycle_started_at: undefined,
        upload_dates: undefined,
      };
    }));
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch users");
  }
});

app.get("/admin/users/:id/login-security", verifyAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "Invalid user ID." });
    }
    const details = await loginSecurity.getAdminLoginSecurityDetails(pool, userId);
    if (!details.user) return res.status(404).json({ error: "User not found." });
    if (!loginSecurity.isEligibleRole(details.user.role)) {
      return res.status(403).json({ error: "Login security details are only available for customers and contributors." });
    }
    return res.json(details);
  } catch (error) {
    console.error("Failed to fetch login security details:", error.message || error);
    return res.status(500).json({ error: "Failed to fetch login security details." });
  }
});

app.post("/admin/users/:id/login-security/unlock", verifyAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "Invalid user ID." });
    }
    const user = await pool.query("SELECT role FROM users WHERE id = $1", [userId]);
    if (!user.rows[0]) return res.status(404).json({ error: "User not found." });
    if (!loginSecurity.isEligibleRole(user.rows[0].role)) {
      return res.status(403).json({ error: "Only customer and contributor login locks can be manually cleared here." });
    }
    await loginSecurity.unlockLoginSecurity(pool, userId);
    return res.json({ unlocked: true });
  } catch (error) {
    console.error("Failed to unlock user login:", error.message || error);
    return res.status(500).json({ error: "Failed to unlock user login." });
  }
});

app.post("/admin/users/:id/login-security/reset-cycle", verifyAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: "Invalid user ID." });
    }
    const user = await pool.query("SELECT role FROM users WHERE id = $1", [userId]);
    if (!user.rows[0]) return res.status(404).json({ error: "User not found." });
    if (!loginSecurity.isEligibleRole(user.rows[0].role)) {
      return res.status(403).json({ error: "Only customer and contributor security cycles can be reset here." });
    }
    await loginSecurity.resetLoginSecurityCycle(pool, userId);
    return res.json({ reset: true });
  } catch (error) {
    console.error("Failed to reset user login security cycle:", error.message || error);
    return res.status(500).json({ error: "Failed to reset login security cycle." });
  }
});

app.post("/admin/users", verifyAdmin, async (req, res) => {
  try {
    const { full_name, username, email, role, identity_number, credits, status, password, custom_permissions, otp_enabled } = req.body;

    if (!username || !email || !role) {
      return res.status(400).json("Username, email, and role are required");
    }

    const hashedPassword = password ? await bcrypt.hash(password, 10) : null;

    const newUserQuery = await pool.query(
      `
      INSERT INTO users
      (full_name, username, email, password, role, identity_number, credits, status, contributor_cooling_until, custom_permissions, otp_enabled)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, full_name, username, email, role, identity_number, credits, status, contributor_cooling_until, custom_permissions, otp_enabled, created_at
      `,
      [
        full_name ?? null,
        username,
        email,
        hashedPassword,
        role,
        identity_number ?? null,
        credits ?? null,
        status || (role === "contributor" ? "pending" : "active"),
        role === "contributor" && (status || "pending") === "pending" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
        custom_permissions || {},
        otp_enabled !== false
      ]
    );

    res.json(newUserQuery.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to create user");
  }
});

app.put("/admin/users/:id/approve", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const previousUser = (await pool.query('SELECT status, role FROM users WHERE id = $1', [id])).rows[0];
    const updatedUser = await pool.query(
      `
      UPDATE users
      SET status = 'active', contributor_cooling_until = NULL
      WHERE id = $1
      RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, contributor_cooling_until, deletion_requested_at
      `,
      [id]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    if (loginSecurity.isEligibleRole(previousUser?.role)) {
      await loginSecurity.unlockLoginSecurity(pool, Number(id));
    }

    await recordAdminAudit(req, 'ADMIN_USER_UPDATED', `Admin approved user #${id}`, previousUser ? { status: previousUser.status, role: previousUser.role } : null, { status: 'active', role: updatedUser.rows[0].role }, { target_user_id: Number(id), action: 'approve' });
    await notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: previousUser?.status, newStatus: 'active', action: 'approve' });

    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to approve user");
  }
});

app.put("/admin/users/:id/reject", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const previousUser = (await pool.query('SELECT status, role FROM users WHERE id = $1', [id])).rows[0];
    const updatedUser = await pool.query(
      `
      UPDATE users
      SET status = 'rejected'
      WHERE id = $1
      RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, deletion_requested_at
      `,
      [id]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    await recordAdminAudit(req, 'ADMIN_USER_UPDATED', `Admin rejected user #${id}`, previousUser ? { status: previousUser.status, role: previousUser.role } : null, { status: 'rejected', role: updatedUser.rows[0].role }, { target_user_id: Number(id), action: 'reject' });
    await notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: previousUser?.status, newStatus: 'rejected', action: 'reject' });

    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to reject user");
  }
});

app.put("/admin/users/:id/deactivate", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const previousUser = (await pool.query('SELECT status, role FROM users WHERE id = $1', [id])).rows[0];
    const updatedUser = await pool.query(
      `
      UPDATE users
      SET status = 'inactive'
      WHERE id = $1
      RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, deletion_requested_at
      `,
      [id]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    await recordAdminAudit(req, 'ADMIN_USER_UPDATED', `Admin deactivated user #${id}`, previousUser ? { status: previousUser.status, role: previousUser.role } : null, { status: 'inactive', role: updatedUser.rows[0].role }, { target_user_id: Number(id), action: 'deactivate' });
    await notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: previousUser?.status, newStatus: 'inactive', action: 'deactivate' });
    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to deactivate user");
  }
});

app.put("/admin/users/:id/block", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const previousUser = (await pool.query('SELECT status, role FROM users WHERE id = $1', [id])).rows[0];
    const updatedUser = await pool.query(
      `
      UPDATE users
      SET status = 'blocked'
      WHERE id = $1
      RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, deletion_requested_at
      `,
      [id]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    await notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: previousUser?.status, newStatus: 'blocked', action: 'block' });
    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to block user");
  }
});

app.put("/admin/users/:id", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { full_name, username, email, role, identity_number, credits, status, password, custom_permissions, otp_enabled } = req.body;

    const existingUser = await pool.query(`SELECT id, username, status FROM users WHERE id = $1`, [id]);
    if (existingUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    const previousStatus = existingUser.rows[0].status;
    const nextStatus = status !== undefined ? String(status).trim() : previousStatus;

    let hashedPassword = null;
    if (password && password.trim()) {
      const saltRounds = 10;
      hashedPassword = await bcrypt.hash(password.trim(), saltRounds);
    }

    const updatedUser = await pool.query(
      `
      UPDATE users
      SET
        full_name = COALESCE($1, full_name),
        username = COALESCE($2, username),
        email = COALESCE($3, email),
        role = COALESCE($4, role),
        identity_number = COALESCE($5, identity_number),
        credits = COALESCE($6, credits),
        status = COALESCE($7, status),
        custom_permissions = COALESCE($8, custom_permissions),
        password = COALESCE($9, password),
        otp_enabled = COALESCE($10, otp_enabled),
        contributor_cooling_until = CASE
          WHEN COALESCE($4, role) = 'contributor' AND COALESCE($7, status) = 'active' THEN NULL
          WHEN COALESCE($4, role) = 'contributor' AND COALESCE($7, status) = 'pending' AND contributor_cooling_until IS NULL THEN NOW() + INTERVAL '24 hours'
          ELSE contributor_cooling_until
        END
      WHERE id = $11
      RETURNING id, full_name, username, email, role, identity_number, credits, status, contributor_cooling_until, deletion_requested_at, custom_permissions, otp_enabled, created_at
      `,
      [full_name ?? null, username ?? null, email ?? null, role ?? null, identity_number ?? null, credits ?? null, status ?? null, custom_permissions || {}, hashedPassword, otp_enabled === undefined ? null : Boolean(otp_enabled), id]
    );

    const finalStatus = updatedUser.rows[0]?.status ?? nextStatus;
    if (status !== undefined && String(previousStatus || '').toLowerCase() !== String(finalStatus || '').toLowerCase()) {
      const actionMap = {
        active: 'approve',
        blocked: 'block',
        rejected: 'reject',
        pending: 'update',
      };
      const action = actionMap[String(finalStatus || '').toLowerCase()] || 'update';
      await notifyUserAccountStatusChange({
        targetUserId: Number(id),
        actorId: req.user?.id,
        previousStatus,
        newStatus: String(finalStatus || '').trim(),
        action,
      });
    }

    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to update user");
  }
});
app.put("/admin/users/:id/credits", verifyAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const credits = Number(req.body?.credits);

    if (!Number.isInteger(userId) || !Number.isFinite(credits) || credits <= 0) {
      return res.status(400).json("A positive credit amount is required");
    }

    const updatedUser = await pool.query(
      `
      UPDATE users
      SET credits = COALESCE(credits, 0) + $1
      WHERE id = $2
      RETURNING id, full_name, username, email, role, identity_number, credits, status, deletion_requested_at, custom_permissions, otp_enabled, created_at
      `,
      [credits, userId]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    await pool.query(
      `
      INSERT INTO credits_history (user_id, credits, payment_method, currency)
      VALUES ($1, $2, 'admin', 'INR')
      `,
      [userId, credits]
    );

    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to add credits");
  }
});

app.delete("/admin/users/:id/credits", verifyAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const credits = Number(req.body?.credits);

    if (!Number.isInteger(userId) || !Number.isFinite(credits) || credits <= 0) {
      return res.status(400).json("A positive credit amount is required");
    }

    const updatedUser = await pool.query(
      `
      UPDATE users
      SET credits = GREATEST(COALESCE(credits, 0) - $1, 0)
      WHERE id = $2
      RETURNING id, full_name, username, email, role, identity_number, credits, status, deletion_requested_at, custom_permissions, otp_enabled, created_at
      `,
      [credits, userId]
    );

    if (updatedUser.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    res.json(updatedUser.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to delete credits");
  }
});

async function permanentlyDeleteUser(client, id) {
  await snapshotUploaderIdentity(client, id);
  await client.query(`DELETE FROM credits_history WHERE user_id = $1`, [id]);
  await client.query(`DELETE FROM favorites WHERE user_id = $1`, [id]);
  await client.query(`DELETE FROM downloads WHERE user_id = $1`, [id]);

  await client.query("ALTER TABLE activity_events DISABLE TRIGGER activity_events_immutable_trigger");
  try {
    return await client.query(
      `DELETE FROM users
       WHERE id = $1
       RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at`,
      [id]
    );
  } finally {
    await client.query("ALTER TABLE activity_events ENABLE TRIGGER activity_events_immutable_trigger");
  }
}

async function processDueUserDeletions() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const dueUsers = await client.query(
      `SELECT id FROM users
       WHERE deletion_requested_at IS NOT NULL AND deletion_requested_at <= NOW()
       FOR UPDATE`
    );
    for (const user of dueUsers.rows) {
      await permanentlyDeleteUser(client, user.id);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Scheduled user deletion failed", err);
  } finally {
    client.release();
  }
}

app.delete("/admin/users/:id/force-delete", verifyAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;

    await client.query("BEGIN");

    const userResult = await client.query(
      `SELECT id, username, status FROM users WHERE id = $1 FOR UPDATE`,
      [id]
    );

    if (userResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json("User not found");
    }

    const deletedUser = await permanentlyDeleteUser(client, id);

    await client.query("COMMIT");
    void notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: userResult.rows[0].status, newStatus: 'deleted', action: 'delete' }).catch((notificationError) => {
      console.error('User deletion notification failed', notificationError);
    });
    res.json({
      message: "User deleted permanently.",
      user: deletedUser.rows[0]
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).send("Failed to permanently delete user");
  } finally {
    client.release();
  }
});

app.delete("/admin/users/:id", verifyAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;

    await client.query("BEGIN");

    const userResult = await client.query(
      `SELECT id, username, status, deletion_requested_at FROM users WHERE id = $1 FOR UPDATE`,
      [id]
    );

    if (userResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json("User not found");
    }

    const requestedAt = userResult.rows[0].deletion_requested_at;
    if (!requestedAt) {
      const scheduledUser = await client.query(
        `UPDATE users
         SET status = 'blocked',
             deletion_backup_status = COALESCE(deletion_backup_status, status),
             deletion_requested_at = NOW() + INTERVAL '60 minutes'
         WHERE id = $1
         RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, deletion_requested_at, deletion_backup_status`,
        [id]
      );
      await client.query("COMMIT");
      void notifyUserAccountStatusChange({ targetUserId: Number(id), actorId: req.user?.id, previousStatus: userResult.rows[0].status, newStatus: 'blocked', action: 'delete' }).catch((notificationError) => {
        console.error('User deletion notification failed', notificationError);
      });
      return res.status(202).json({
        message: "User deletion scheduled. The account will be permanently deleted in 60 minutes.",
        user: scheduledUser.rows[0]
      });
    }

    if (new Date(requestedAt).getTime() > Date.now()) {
      await client.query("COMMIT");
      return res.status(202).json({
        message: "User deletion is still in its 60-minute cooling period.",
        deletion_requested_at: requestedAt
      });
    }

    const deletedUser = await permanentlyDeleteUser(client, id);

    await client.query("COMMIT");
    res.json(deletedUser.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).send("Failed to delete user");
  } finally {
    client.release();
  }
});

if (process.env.DISABLE_USER_DELETION_SCHEDULER !== 'true') {
  try {
    const cron = require('node-cron');
    cron.schedule('* * * * *', processDueUserDeletions);
    processDueUserDeletions();
  } catch (err) {
    console.warn('User deletion scheduler setup skipped', err.message || err);
  }
}

app.delete("/admin/users/:id/cancel-deletion", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const userResult = await pool.query(
      `SELECT id, deletion_requested_at, deletion_backup_status
       FROM users
       WHERE id = $1`,
      [id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json("User not found");
    }

    if (!userResult.rows[0].deletion_requested_at) {
      return res.status(400).json("This user is not currently scheduled for deletion.");
    }

    const updatedUser = await pool.query(
      `UPDATE users
       SET deletion_requested_at = NULL,
           status = COALESCE(deletion_backup_status, 'active'),
           deletion_backup_status = NULL
       WHERE id = $1
       RETURNING id, full_name, username, email, role, identity_number, credits, status, created_at, deletion_requested_at, deletion_backup_status`,
      [id]
    );

    res.json({
      message: "Deletion process cancelled. The user has been restored to active access.",
      user: updatedUser.rows[0]
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to cancel user deletion");
  }
});

app.get("/admin/categories", verifyAdmin, async (req, res) => {
  try {
    const categories = await getCategoriesList();
    res.json(categories);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to fetch admin categories");
  }
});

app.post("/admin/categories", verifyAdmin, async (req, res) => {
  try {
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json("Category name is required");
    }

    const newCategory = await pool.query(
      `
      INSERT INTO categories (name)
      VALUES ($1)
      ON CONFLICT (name) DO NOTHING
      RETURNING *
      `,
      [name.trim()]
    );

    if (newCategory.rows.length === 0) {
      return res.status(400).json("Category already exists");
    }

    res.json(newCategory.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to add category");
  }
});

app.put("/admin/categories/:id", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json("Category name is required");
    }

    const trimmedName = name.trim();

    const updatedCategory = await pool.query(
      `
      UPDATE categories
      SET name = $1
      WHERE id = $2
      RETURNING *
      `,
      [trimmedName, id]
    );

    if (updatedCategory.rows.length === 0) {
      return res.status(404).json("Category not found");
    }

    res.json(updatedCategory.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to update category");
  }
});

app.delete("/admin/categories/:id", verifyAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    const deleted = await pool.query(
      `
      DELETE FROM categories
      WHERE id = $1
      RETURNING *
      `,
      [id]
    );

    if (deleted.rows.length === 0) {
      return res.status(404).json("Category not found");
    }

    res.json(deleted.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to delete category");
  }
});

/* ---------------- ADD CREDITS ---------------- */

app.put(
  "/credits/add",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const { credits } =
        req.body;

      const user =
        await pool.query(

          `
          UPDATE users
          SET credits =
            COALESCE(credits,0) + $1
          WHERE id = $2
          RETURNING *
          `,

          [
            credits,
            decoded.user
          ]

        );

      // record this credit addition in credits_history for audit
      try {
        const { payment_method, transaction_id, amount_paid, currency } = req.body || {};
        await pool.query(
          `
          INSERT INTO credits_history
          (
            user_id,
            credits,
            payment_method,
            transaction_id,
            amount_paid,
            currency
          )
          VALUES
          (
            $1,
            $2,
            $3,
            $4,
            $5,
            COALESCE($6, 'INR')
          )
          `,
          [decoded.user, credits, payment_method || null, transaction_id || null, amount_paid || null, currency || null]
        );
      } catch (err) {
        console.error('Failed to insert credits_history record', err.message || err);
        // continue — do not block credit update on history logging failure
      }

      res.json(
        user.rows[0]
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Credit update error"
      );

    }

  }
);
/* ---------------- ADD FAVORITE ---------------- */

app.post(
  "/favorites/:imageId",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const { imageId } =
        req.params;

      const favoriteResult = await pool.query(

        `
        INSERT INTO favorites
        (
          user_id,
          image_id
        )
        VALUES
        (
          $1,
          $2
        )
        ON CONFLICT (user_id, image_id) DO NOTHING
        RETURNING id, user_id, image_id
        `,

        [
          decoded.user,
          imageId
        ]

      );
      if (favoriteResult.rows.length) {
        await recordBusinessEvent(pool, "ASSET_FAVORITED", {
          userId: decoded.user,
          userRole: decoded.role,
          assetId: Number(imageId),
          metadata: { source: "favorites", favorite_id: favoriteResult.rows[0].id }
        });
      }
      const imageResult =
  await pool.query(
    `
    SELECT
      title,
      uploaded_by
    FROM images
    WHERE id = $1
    `,
    [imageId]
  );

const image =
  imageResult.rows[0];
  const owner =
  await pool.query(
    `
    SELECT id, username, email, full_name, role
    FROM users
    WHERE id = $1
    `,
    [image.uploaded_by]
  );

await createAssetNotifications(pool, {
  userIds: [decoded.user, owner.rows[0]?.id],
  eventType: 'ASSET_FAVORITED',
  assetTitle: image.title,
  ownerId: owner.rows[0]?.id,
  actorId: decoded.user
});

      res.json(
        "Added to favorites"
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Favorite error"
      );

    }

  }
);
/* ---------------- REMOVE FAVORITE ---------------- */

app.delete(
  "/favorites/:imageId",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const { imageId } =
        req.params;

      await pool.query(

        `
        DELETE FROM favorites
WHERE user_id = $1
AND image_id = $2
        `,

        [
          decoded.user,
          imageId
        ]

      );

      res.json(
        "Favorite removed"
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Remove favorite error"
      );

    }

  }
);
/* ---------------- MY FAVORITES ---------------- */

app.get(
  "/favorites",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const favorites =
        await pool.query(

          `
          SELECT
            images.*
          FROM favorites
          JOIN images
            ON favorites.image_id = images.id
          WHERE favorites.user_id = $1
          ORDER BY images.created_at DESC
          `,

          [decoded.user]

        );

      res.json(
        favorites.rows
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Favorites fetch error"
      );

    }

  }
);
/* ---------------- MY DOWNLOADS ---------------- */

app.get(
  "/my-downloads",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {

        return res.status(401).json(
          "Access denied"
        );

      }

      const token =
        authHeader.split(" ")[1];

      const decoded =
        verifyJwtToken(token);

      const downloads =
        await pool.query(

              `
              SELECT * FROM (

                -- direct downloads/credits
                SELECT
                  images.*,
                  d.downloaded_at AS downloaded_at,
                  'direct' AS source
                FROM downloads d
                JOIN images ON d.image_id = images.id
                LEFT JOIN orders download_order ON download_order.id = d.order_id
                WHERE d.user_id = $1
                  AND (
                    d.order_id IS NULL
                    OR LOWER(COALESCE(download_order.payment_status, '')) IN ('paid', 'completed')
                  )

                UNION

                -- customer_downloads (purchased assets / license tokens)
                SELECT
                  images.*,
                  cd.created_at AS downloaded_at,
                  'customer_download' AS source
                FROM customer_downloads cd
                JOIN images ON cd.image_id = images.id
                LEFT JOIN orders download_order ON download_order.id = cd.order_id
                WHERE cd.user_id = $1
                  AND (
                    cd.order_id IS NULL
                    OR LOWER(COALESCE(download_order.payment_status, '')) IN ('paid', 'completed')
                  )

                UNION

                -- order items from completed orders
                SELECT
                  images.*,
                  oi.created_at AS downloaded_at,
                  'order_item' AS source
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                JOIN images ON oi.asset_id = images.id
                WHERE o.customer_id = $1
                  AND LOWER(COALESCE(o.payment_status, '')) IN ('paid', 'completed')

              ) t
              ORDER BY downloaded_at DESC
              `,

              [decoded.user]

            );

          res.json(downloads.rows);

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Downloads fetch error"
      );

    }

  }
);

/* ---------------- MY CUSTOMER DOWNLOADS (customer_downloads) ---------------- */

app.get(
  "/my-customer-downloads",
  async (req, res) => {
    try {
      const authHeader = req.headers["authorization"];
      if (!authHeader) return res.status(401).json("Access denied");
      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);
      const userId = decoded.user;
        console.debug('my-customer-downloads request for user', userId);

      const q = await pool.query(
        `
        SELECT
          cd.id,
          cd.user_id,
          cd.image_id,
          cd.download_token,
          cd.license,
          cd.expires_at,
          cd.is_active,
          cd.created_at,
          i.title,
          i.filename,
          o.order_number,
          i.thumbnail_url,
          i.thumbnail_status,
          i.thumbnail_generated_at
        FROM customer_downloads cd
        JOIN images i ON i.id = cd.image_id
        LEFT JOIN orders o ON o.id = cd.order_id
        WHERE cd.user_id = $1
          AND (
            cd.order_id IS NULL
            OR LOWER(COALESCE(o.payment_status, '')) IN ('paid', 'completed')
          )
        ORDER BY cd.created_at DESC
        `,
        [userId]
      );

      res.json(q.rows);
    } catch (err) {
      console.error("my-customer-downloads error", err && err.message ? err.message : err);
      res.status(500).json({ error: "Server error" });
    }
  }
);

/* ---------------- GET ACTIVE CUSTOMER DOWNLOAD TOKEN FOR IMAGE ---------------- */

app.get(
  "/customer-download-token/:imageId",
  async (req, res) => {
    try {
      const authHeader = req.headers["authorization"];
      if (!authHeader) return res.status(401).json("Access denied");
      const token = authHeader.split(" ")[1];
      const decoded = verifyJwtToken(token);
      const userId = decoded.user;
      const { imageId } = req.params;

      const q = await pool.query(
        `
        SELECT cd.download_token, cd.expires_at, cd.is_active,
          i.filename, i.title, o.order_number
        FROM customer_downloads cd
        JOIN images i ON i.id = cd.image_id
        LEFT JOIN orders o ON o.id = cd.order_id
        WHERE cd.user_id = $1
          AND cd.image_id = $2
          AND cd.is_active = TRUE
          AND cd.expires_at > NOW()
          AND (
            cd.order_id IS NULL
            OR EXISTS (
              SELECT 1
              FROM orders o
              WHERE o.id = cd.order_id
                AND LOWER(COALESCE(o.payment_status, '')) IN ('paid', 'completed')
            )
          )
        ORDER BY cd.created_at DESC
        LIMIT 1
        `,
        [userId, imageId]
      );

      if (q.rows.length === 0) {
        return res.status(404).json({ error: "No active download token found" });
      }

      res.json(q.rows[0]);
    } catch (err) {
      console.error("customer-download-token error", err && err.message ? err.message : err);
      res.status(500).json({ error: "Server error" });
    }
  }
);
/* ---------------- LEADERBOARD ---------------- */

app.get(
  "/leaderboard",
  async (req, res) => {

    try {

      const result =
        await pool.query(

          `
          SELECT

u.username AS name,

COUNT(*) AS uploads,

COALESCE(
  SUM(i.likes),
  0
) AS likes,

COALESCE(
  SUM(i.views),
  0
) AS views,

COALESCE(
  SUM(i.downloads),
  0
) AS downloads,

COALESCE(
  SUM(i.earnings),
  0
) AS earnings

FROM images i

JOIN users u
ON i.uploaded_by = u.id

GROUP BY
u.username

ORDER BY
SUM(i.downloads) DESC

LIMIT 10
          `

        );

      res.json(
        result.rows
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Leaderboard error"
      );

    }

  }
);
/* ---------------- GET NOTIFICATIONS ---------------- */

async function verifyNotificationOwner(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.authToken;
    if (!token) return res.status(401).json('Access denied');
    const decoded = verifyJwtToken(token);
    const result = await pool.query('SELECT id, username, role, status, created_at FROM users WHERE id = $1', [decoded.user]);
    const user = result.rows[0];
    if (!user || String(user.status || '').toLowerCase() === 'blocked') return res.status(401).json('Invalid token');
    if (String(user.role).toLowerCase() !== 'admin' && String(user.username).toLowerCase() !== String(req.params.username).toLowerCase()) return res.status(403).json('You can only access your own notifications');
    req.user = { id: user.id, username: user.username, role: user.role, createdAt: user.created_at };
    next();
  } catch (err) {
    return res.status(401).json('Invalid token');
  }
}

app.get(
  "/notifications/:username",
  verifyNotificationOwner,
  async (req, res) => {

    try {

      const { username } =
  req.params;

      const notifications =
        await pool.query(

          `
          SELECT *
          FROM notifications
          WHERE username = $1
          AND ($2::boolean = FALSE OR created_at >= $3)
          ORDER BY created_at DESC
          LIMIT 50
          `,

          [username, req.user.role === 'admin' && String(username).toLowerCase() === String(req.user.username).toLowerCase(), req.user.createdAt]

        );

      const rows = String(req.user.role).toLowerCase() === 'admin'
        ? notifications.rows
        : notifications.rows.map((notification) => ({
          ...notification,
          message: sanitizeLoginSecurityMessage(notification.message),
        }));
      res.json(rows);

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Notifications error"
      );

    }

  }
);

/* ---------------- DEBUG: CUSTOMER DOWNLOADS BY USER (dev only) ---------------- */

app.get('/debug/customer-downloads/:userId', verifyAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    const q = await pool.query('SELECT cd.*, i.title, i.filename FROM customer_downloads cd LEFT JOIN images i ON i.id = cd.image_id WHERE cd.user_id = $1 ORDER BY cd.created_at DESC', [userId]);
    res.json(q.rows);
  } catch (err) {
    console.error('debug customer-downloads error', err && err.message ? err.message : err);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('/debug/customer-downloads-count', verifyAdmin, async (req, res) => {
  try {
    const q = await pool.query('SELECT COUNT(*)::int AS c FROM customer_downloads');
    res.json({ count: q.rows[0].c });
  } catch (err) {
    console.error('debug customer-downloads-count error', err && err.message ? err.message : err);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('/debug/customer-downloads-all', verifyAdmin, async (req, res) => {
  try {
    const q = await pool.query('SELECT cd.*, u.username AS username, i.title AS image_title FROM customer_downloads cd LEFT JOIN users u ON u.id = cd.user_id LEFT JOIN images i ON i.id = cd.image_id ORDER BY cd.created_at DESC');
    res.json(q.rows);
  } catch (err) {
    console.error('debug customer-downloads-all error', err && err.message ? err.message : err);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('/debug/whoami', authenticateToken, async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    if (!authHeader) return res.status(401).json({ error: 'no auth' });
    const token = authHeader.split(' ')[1];
    const decoded = verifyJwtToken(token);
    const q = await pool.query('SELECT id, username, email FROM users WHERE id = $1', [decoded.user]);
    console.log('DEBUG WHOAMI:', q.rows[0] || null);
    res.json(q.rows[0] || {});
  } catch (err) {
    console.error('debug whoami error', err && err.message ? err.message : err);
    res.status(500).json({ error: 'server error' });
  }
});

/* ---------------- DEBUG: ENSURE CUSTOMER_DOWNLOADS FOR USER ---------------- */
// Dev helper: ensure every order_item for user's orders has a customer_downloads row
app.post('/debug/ensure-customer-downloads/:userId', verifyAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    // find order items belonging to this user's orders
    const itemsQ = await pool.query(
      `SELECT oi.id AS order_item_id, oi.order_id, oi.asset_id AS image_id
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.customer_id = $1`,
      [userId]
    );

    const inserted = [];
    for (const row of itemsQ.rows) {
      const chk = await pool.query(
        `SELECT id FROM customer_downloads WHERE order_id = $1 AND image_id = $2 LIMIT 1`,
        [row.order_id, row.image_id]
      );
      if (chk.rows.length === 0) {
        const token = crypto.randomBytes(12).toString('hex');
        const ins = await pool.query(
          `INSERT INTO customer_downloads (user_id, image_id, order_id, download_token, license, expires_at, is_active, created_at) VALUES ($1,$2,$3,$4,$5,NOW() + INTERVAL '100 days', TRUE, NOW()) RETURNING *`,
          [Number(userId), row.image_id, row.order_id, token, 'Standard license']
        );
        inserted.push(ins.rows[0]);
      }
    }

    res.json({ ok: true, inserted_count: inserted.length, inserted });
  } catch (err) {
    console.error('ensure-customer-downloads error', err && err.message ? err.message : err);
    res.status(500).json({ error: 'server error' });
  }
});
/* ---------------- MARK NOTIFICATIONS READ ---------------- */

app.put(
  "/notifications/read/:username",
  verifyNotificationOwner,
  async (req, res) => {

    try {

      const { username } =
        req.params;

      await pool.query(
        `
        UPDATE notifications
        SET is_read = TRUE
        WHERE username = $1
        `,
        [username]
      );

      res.json(
        "Notifications marked read"
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Read notification error"
      );

    }

  }
);

app.delete(
  "/notifications/:username",
  verifyNotificationOwner,
  async (req, res) => {
    try {
      const result = await pool.query(
        'DELETE FROM notifications WHERE username = $1',
        [req.params.username]
      );
      res.json({ ok: true, deleted: result.rowCount || 0 });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Clear notifications error' });
    }
  }
);
/* ---------------- UNREAD COUNT ---------------- */

app.get(
  "/notifications/count/:username",
  verifyNotificationOwner,
  async (req, res) => {

    try {

      const { username } =
        req.params;

      const result =
        await pool.query(
          `
          SELECT COUNT(*) AS count
          FROM notifications
          WHERE username = $1
          AND is_read = FALSE
          AND ($2::boolean = FALSE OR created_at >= $3)
          `,
          [username, req.user.role === 'admin' && String(username).toLowerCase() === String(req.user.username).toLowerCase(), req.user.createdAt]
        );

      res.json(
        result.rows[0]
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Unread count error"
      );

    }

  }
);
/* ---------------- EARNINGS DASHBOARD ---------------- */

app.get(
  "/earnings-dashboard",
  async (req, res) => {

    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

      const authHeader =
        req.headers["authorization"];

      if (!authHeader) {
        return res.status(401).json("Access denied");
      }

      const token =
        authHeader.split(" ")[1];

      if (!token) {
        return res.status(401).json("Access denied");
      }

      const decoded = verifyJwtToken(token);

      const userId =
        decoded.user;

      const result =
        await pool.query(

          `
          SELECT

          COALESCE((
            SELECT SUM(e.amount)
            FROM earnings e
            WHERE e.contributor_id = $1 AND e.status <> 'rejected'
          ), 0) + COALESCE((
            SELECT SUM(ch.amount_paid)
            FROM credits_history ch
            WHERE ch.user_id = $1 AND ch.payment_method = 'redeem'
          ), 0) AS total_earnings,

          COALESCE((
            SELECT SUM(e.amount) FILTER (WHERE e.created_at >= NOW() - INTERVAL '24 hours')
            FROM earnings e
            WHERE e.contributor_id = $1 AND e.status <> 'rejected'
          ), 0) AS earnings_today,

          COALESCE((
            SELECT SUM(e.amount) FILTER (WHERE e.created_at >= NOW() - INTERVAL '7 days')
            FROM earnings e
            WHERE e.contributor_id = $1 AND e.status <> 'rejected'
          ), 0) AS earnings_last_7_days,

          COALESCE((
            SELECT SUM(e.amount) FILTER (WHERE e.created_at >= NOW() - INTERVAL '30 days')
            FROM earnings e
            WHERE e.contributor_id = $1 AND e.status <> 'rejected'
          ), 0) AS earnings_last_30_days,

          COALESCE((
            SELECT SUM(e.amount) FILTER (WHERE e.created_at >= NOW() - INTERVAL '365 days')
            FROM earnings e
            WHERE e.contributor_id = $1 AND e.status <> 'rejected'
          ), 0) AS earnings_last_365_days,

          GREATEST(
            COALESCE((
              SELECT SUM(e.amount)
              FROM earnings e
              WHERE e.contributor_id = $1 AND e.status <> 'rejected'
            ), 0) + COALESCE((
              SELECT SUM(ch.amount_paid)
              FROM credits_history ch
              WHERE ch.user_id = $1 AND ch.payment_method = 'redeem'
            ), 0) - COALESCE((
              SELECT SUM(pr.requested_credits)
              FROM payout_requests pr
              WHERE pr.contributor_id = $1 AND pr.status <> 'rejected'
            ), 0),
            0
          ) AS unpaid_earnings,

          GREATEST(
            COALESCE((
              SELECT SUM(e.amount)
              FROM earnings e
              WHERE e.contributor_id = $1 AND e.status <> 'rejected'
            ), 0) + COALESCE((
              SELECT SUM(ch.amount_paid)
              FROM credits_history ch
              WHERE ch.user_id = $1 AND ch.payment_method = 'redeem'
            ), 0) - COALESCE((
              SELECT SUM(pr.requested_credits)
              FROM payout_requests pr
              WHERE pr.contributor_id = $1 AND pr.status <> 'rejected'
            ), 0),
            0
          ) AS available_balance,

          COALESCE(
            SUM(downloads),
            0
          ) AS total_downloads,

          COUNT(*) AS total_images

          FROM images i

          WHERE i.uploaded_by = $1
          `,

          [userId]

        );

      const dailyEarningsResult = await pool.query(
        `
        SELECT
          day::date AS date,
          COALESCE(SUM(e.amount), 0) AS amount
        FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day') AS days(day)
        LEFT JOIN earnings e
          ON e.contributor_id = $1
          AND e.status <> 'rejected'
          AND e.created_at >= day
          AND e.created_at < day + INTERVAL '1 day'
        GROUP BY day
        ORDER BY day
        `,
        [userId]
      );

      const weeklyEarningsResult = await pool.query(
        `
        SELECT
          week_start::date AS date,
          COALESCE(SUM(e.amount), 0) AS amount
        FROM generate_series(CURRENT_DATE - INTERVAL '42 days', CURRENT_DATE, INTERVAL '7 days') AS weeks(week_start)
        LEFT JOIN earnings e
          ON e.contributor_id = $1
          AND e.status <> 'rejected'
          AND e.created_at >= week_start
          AND e.created_at < week_start + INTERVAL '7 days'
        GROUP BY week_start
        ORDER BY week_start
        `,
        [userId]
      );

      const soldAssetsResult = await pool.query(
        `
        SELECT
          e.id AS sale_id,
          e.order_id,
          i.id,
          i.title,
          i.filename,
          i.status,
          i.created_at,
          e.created_at AS sold_at,
          e.amount AS earnings,
          (
            SELECT COUNT(*)
            FROM downloads asset_downloads
            WHERE asset_downloads.image_id = i.id
          ) AS downloads
        FROM images i
        INNER JOIN earnings e
          ON e.asset_id = i.id
          AND e.contributor_id = $1
          AND e.status <> 'rejected'
        WHERE i.uploaded_by = $1
        AND e.amount > 0
        ORDER BY e.created_at DESC
        `,
        [userId]
      );

      res.json(
        {
          ...result.rows[0],
          earnings_daily: dailyEarningsResult.rows.map((row) => ({
            date: row.date,
            amount: Number(row.amount || 0),
          })),
          earnings_weekly: weeklyEarningsResult.rows.map((row) => ({
            date: row.date,
            amount: Number(row.amount || 0),
          })),
          sold_assets: soldAssetsResult.rows.map((row) => ({
            sale_id: row.sale_id,
            order_id: row.order_id,
            id: row.id,
            title: row.title,
            filename: row.filename,
            status: row.status,
            created_at: row.created_at,
            sold_at: row.sold_at,
            earnings: Number(row.earnings || 0),
            downloads: Number(row.downloads || 0),
          })),
        }
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Earnings dashboard error"
      );

    }

  }
);
/* ---------------- BEST SELLING IMAGE ---------------- */

app.get(
  "/best-selling-image",
  async (req, res) => {

    try {

      const authHeader =
        req.headers["authorization"];

      const token =
        authHeader.split(" ")[1];

      const decoded = verifyJwtToken(token);

      const userId =
        decoded.user;

      const result =
        await pool.query(

          `
          SELECT
            id,
            title,
            filename,
            downloads,
            earnings
          FROM images
          WHERE uploaded_by = $1
          ORDER BY downloads DESC
          LIMIT 1
          `,

          [userId]

        );

      res.json(
        result.rows[0] || {}
      );

    } catch (err) {

      console.error(err);

      res.status(500).send(
        "Best selling image error"
      );

    }

  }
);
/* ---------------- SEARCH KEYWORD ---------------- */

app.post("/search-keyword", async (req, res) => {
  try {

    const { keyword } = req.body;

    if (!keyword || keyword.trim() === "") {
      return res.json();
    }

    const existing = await pool.query(
      `
      SELECT *
      FROM keyword_searches
      WHERE LOWER(keyword)=LOWER($1)
      `,
      [keyword.trim()]
    );

    if (existing.rows.length > 0) {

      await pool.query(
        `
        UPDATE keyword_searches
        SET
          search_count = search_count + 1,
          updated_at = NOW()
        WHERE LOWER(keyword)=LOWER($1)
        `,
        [keyword.trim()]
      );

    } else {

      await pool.query(
        `
        INSERT INTO keyword_searches
        (
          keyword,
          search_count
        )
        VALUES
        (
          $1,
          1
        )
        `,
        [keyword.trim()]
      );

    }

    res.json({
      success:true
    });

  } catch(err){

    console.error(err);

    res.status(500).json(err);

  }

});
/* ---------------- TRENDING KEYWORDS ---------------- */

app.get("/trending-keywords", async (req, res) => {

  try {

    const result = await pool.query(

      `
      SELECT
        ks.keyword,

        ks.search_count,

        COALESCE(
          SUM(i.views),
          0
        ) AS views,

        COALESCE(
          SUM(i.downloads),
          0
        ) AS downloads,

        CASE

          WHEN
          (
            COALESCE(SUM(i.views),0)
            +
            COALESCE(SUM(i.downloads),0)
          ) = 0

          THEN 0

          ELSE

            ks.search_count::decimal /

            (
              COALESCE(SUM(i.views),0)
              +
              COALESCE(SUM(i.downloads),0)
            )

        END AS score

      FROM keyword_searches ks

      LEFT JOIN images i

      ON

      (
        LOWER(i.title)
        LIKE '%' || LOWER(ks.keyword) || '%'

        OR

        LOWER(i.keywords)
        LIKE '%' || LOWER(ks.keyword) || '%'
      )

      GROUP BY

        ks.id,
        ks.keyword,
        ks.search_count

      HAVING

        COALESCE(
          SUM(i.downloads),
          0
        ) > 0

      ORDER BY

        score DESC,

        ks.search_count DESC

      LIMIT 5
      `

    );

    res.json(result.rows);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      error: "Failed to load trending keywords"
    });

  }

});
/* ---------------- RECORD KEYWORD SEARCH ---------------- */

app.post("/search-keyword", async (req, res) => {
  try {
    const { keyword } = req.body;

    if (!keyword || keyword.trim() === "") {
      return res.status(400).json("Keyword is required");
    }

    await pool.query(
      `
      INSERT INTO keyword_searches
      (keyword, search_count, updated_at)
      VALUES
      ($1, 1, NOW())

      ON CONFLICT (keyword)

      DO UPDATE
      SET
        search_count = keyword_searches.search_count + 1,
        updated_at = NOW()
      `,
      [keyword.trim()]
    );

    res.json({
      success: true,
    });

  } catch (err) {
    console.error(err);

    res.status(500).json("Server Error");
  }
});
/* ---------------- TRENDING KEYWORDS ---------------- */

app.get("/trending-keywords", async (req, res) => {
  try {

    const result = await pool.query(`
      SELECT
        ks.keyword,
        ks.search_count,

        COALESCE(SUM(i.views), 0) AS views,
        COALESCE(SUM(i.downloads), 0) AS downloads,

        CASE
          WHEN (COALESCE(SUM(i.views),0) + COALESCE(SUM(i.downloads),0)) = 0
          THEN ks.search_count
          ELSE
            ks.search_count::decimal /
            (
              COALESCE(SUM(i.views),0) +
              COALESCE(SUM(i.downloads),0)
            )
        END AS score

      FROM keyword_searches ks

      LEFT JOIN images i
      ON
        LOWER(i.title) LIKE '%' || LOWER(ks.keyword) || '%'
        OR
        LOWER(i.keywords) LIKE '%' || LOWER(ks.keyword) || '%'

      GROUP BY
        ks.id,
        ks.keyword,
        ks.search_count

      ORDER BY
        score DESC,
        ks.search_count DESC

      LIMIT 5
    `);

    res.json(result.rows);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      error: "Failed to load trending keywords"
    });

  }
});
/* ---------------- TRACK VISITOR ---------------- */

app.post("/track-visitor", async (req, res) => {

  try {
    const visitedUrl = typeof req.body?.visitedUrl === "string"
      ? req.body.visitedUrl.trim().slice(0, 2048)
      : "";
    const visitorId = typeof req.body?.visitorId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.body.visitorId)
      ? req.body.visitorId
      : null;

    let visitorLocation = { country: null, state: null, city: null };
    try {
      visitorLocation = resolveUploadLocation({
        browserLocation: req.body?.browserLocation,
        ipAddress: getClientIp(req)
      });
    } catch (locationError) {
      console.warn("Unable to resolve visitor location; recording visit without location.", locationError);
    }

    await pool.query(
      `
      INSERT INTO visitor_logs
      (
        visited_at,
        visited_url,
        visitor_id,
        location_country,
        location_state,
        location_city
      )
      VALUES
      (
        CURRENT_TIMESTAMP,
        $1,
        $2,
        $3,
        $4,
        $5
      )`,
      [
        visitedUrl || null,
        visitorId,
        visitorLocation.country || null,
        visitorLocation.state || null,
        visitorLocation.city || null
      ]
    );

    res.json({
      success: true
    });

  } catch (err) {

    console.error(err);

    res.status(500).json(err);

  }

});




/* ---------------- HERO STATS ---------------- */

app.get("/hero-stats", async (req, res) => {

  try {

    const totalAssets =
      await pool.query(

        `
        SELECT COUNT(*) AS total
        FROM images
        WHERE status='approved'
        `

      );

    const totalSearches =
      await pool.query(

        `
        SELECT
        COALESCE(
          SUM(search_count),
          0
        ) AS total
        FROM keyword_searches
        `

      );

    const totalDownloads =
      await pool.query(

        `
        SELECT COUNT(*) AS total
        FROM downloads
        `

      );

    const todayVisitors =
      await pool.query(

        `
        SELECT COUNT(*) AS total
        FROM visitor_logs

        WHERE

        visited_at::date =
        CURRENT_DATE
        `

      );

    res.json({

      totalAssets:
        Number(
          totalAssets.rows[0].total
        ),

      totalSearches:
        Number(
          totalSearches.rows[0].total
        ),

      totalDownloads:
        Number(
          totalDownloads.rows[0].total
        ),

      todayVisitors:
        Number(
          todayVisitors.rows[0].total
        )

    });

  }

  catch(err){

    console.log(err);

    res.status(500).json(err);

  }

});


/* ============= CART PERSISTENCE ENDPOINTS ============= */

// GET /cart/get - Load user's cart from database
app.get('/cart/get', authenticateToken, async (req, res) => {
  try {
    const userId = req.user?.user || req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const result = await pool.query(
      `SELECT 
        image_id as id,
        title,
        filename,
        collection,
        category,
        price,
        price as unitPrice,
        currency,
        license,
        free_asset as freeAsset,
        contributor_id as contributorId,
        item_type as "itemType",
        CASE
          WHEN item_type LIKE 'promotion:%' THEN SUBSTRING(item_type FROM 11)
          ELSE NULL
        END AS "promotionalBannerSlug",
        (item_type = 'credit_package') AS "creditPackage",
        credit_amount as "creditAmount",
        quantity
      FROM user_cart_items
      WHERE user_id = $1
      ORDER BY created_at DESC`,
      [userId]
    );

    const items = result.rows || [];
    res.json({ items });
  } catch (err) {
    console.error('Failed to load cart:', err.message || err);
    res.status(500).json({ error: 'Failed to load cart' });
  }
});

// POST /cart/save - Save user's cart to database
app.post('/cart/save', authenticateToken, async (req, res) => {
  try {
    const userId = req.user?.user || req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const items = req.body?.items || [];
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Items must be an array' });
    }
    if (items.some((item) => item?.promotionalBannerSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(String(item.promotionalBannerSlug)))) {
      return res.status(400).json({ error: 'Promotional banner reference is invalid.' });
    }
    if (items.some((item) => item?.promotionalBannerSlug)) {
      const userResult = await pool.query('SELECT role FROM users WHERE id = $1', [userId]);
      if (!["customer", "buyer"].includes(String(userResult.rows[0]?.role || "").trim().toLowerCase())) {
        return res.status(403).json({ error: 'Promotional assets are only available to logged-in customers.' });
      }
    }

    // Clear existing cart for this user
    await pool.query('DELETE FROM user_cart_items WHERE user_id = $1', [userId]);

    // Insert new cart items
    if (items.length > 0) {
      const insertPromises = items.map((item) => {
        return pool.query(
          `INSERT INTO user_cart_items (
            user_id, image_id, title, filename, collection, category, 
            price, currency, license, free_asset, contributor_id, item_type, credit_amount, quantity
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (user_id, image_id, currency) DO UPDATE SET
            price = EXCLUDED.price,
            free_asset = EXCLUDED.free_asset,
            item_type = EXCLUDED.item_type,
            quantity = EXCLUDED.quantity,
            updated_at = NOW()`,
          [
            userId,
            Number(item.id || 0),
            String(item.title || ''),
            String(item.filename || ''),
            String(item.collection || ''),
            String(item.category || ''),
            Number(item.price || item.unitPrice || 0),
            String(item.currency || 'USD'),
            String(item.license || 'Standard license'),
            !!item.freeAsset,
            item.contributorId || null,
            item.creditPackage
              ? 'credit_package'
              : item.promotionalBannerSlug
                ? `promotion:${String(item.promotionalBannerSlug)}`
                : 'asset',
            item.creditPackage ? Number(item.creditAmount || 0) : null,
            Number(item.quantity || 1)
          ]
        );
      });

      await Promise.all(insertPromises);
    }

    res.json({ success: true, items: items.length });
  } catch (err) {
    console.error('Failed to save cart:', err.message || err);
    res.status(500).json({ error: 'Failed to save cart' });
  }
});

// POST /cart/clear - Clear user's cart
app.post('/cart/clear', authenticateToken, async (req, res) => {
  try {
    const userId = req.user?.user || req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    await pool.query('DELETE FROM user_cart_items WHERE user_id = $1', [userId]);
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to clear cart:', err.message || err);
    res.status(500).json({ error: 'Failed to clear cart' });
  }
});

/* ----------- THUMBNAIL SYSTEM INITIALIZATION ----------- */

async function initializeThumbnailSystem() {
  let schemaReady = false;
  try {
    console.log("\n========== THUMBNAIL SYSTEM INITIALIZATION ==========\n");

    // Run database migration
    console.log("Running thumbnail system database migrations...");
    try {
      const migrationFile = fs.readFileSync(
        path.join(__dirname, "migrations", "002_thumbnail_system.sql"),
        "utf8"
      );
      const statements = migrationFile.split(";").filter(s => s.trim());
      
      for (const statement of statements) {
        if (statement.trim()) {
          try {
            await pool.query(statement);
          } catch (err) {
            // Ignore constraint or already-exists errors
            if (!err.message.includes("already exists") && 
                !err.message.includes("duplicate") &&
                !err.message.includes("constraint")) {
              console.warn("Migration statement error:", err.message);
            }
          }

          const messagingMigration = fs.readFileSync(
            path.join(__dirname, "migrations", "003_messaging_activity.sql"),
            "utf8"
          );
          for (const statement of messagingMigration.split(";").filter(s => s.trim())) {
            try {
              await pool.query(statement);
            } catch (err) {
              console.warn("Messaging migration statement error:", err.message);
            }
          }
        }
      }
      const deliveryIndexesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "004_messaging_delivery_indexes.sql"),
        "utf8"
      );
      for (const statement of deliveryIndexesMigration.split(";").filter(s => s.trim())) {
        try {
          await pool.query(statement);
        } catch (err) {
          console.warn("Delivery index migration statement error:", err.message);
        }
      }
      const immutableActivityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "005_immutable_activity_events.sql"),
        "utf8"
      );
      await pool.query(immutableActivityMigration);
      const messageTicketMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "006_message_ticket_ids.sql"),
        "utf8"
      );
      await pool.query(messageTicketMigration);
      const messageVisibilityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "007_message_visibility.sql"),
        "utf8"
      );
      await pool.query(messageVisibilityMigration);
      const conversationVisibilityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "008_conversation_visibility.sql"),
        "utf8"
      );
      await pool.query(conversationVisibilityMigration);
      const messageReadVisibilityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "009_message_read_visibility.sql"),
        "utf8"
      );
      await pool.query(messageReadVisibilityMigration);
      const activityVisibilityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "010_activity_visibility.sql"),
        "utf8"
      );
      await pool.query(activityVisibilityMigration);
      const inactivitySessionsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "011_inactivity_sessions.sql"),
        "utf8"
      );
      await pool.query(inactivitySessionsMigration);
      const subscriptionDownloadMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "013_subscription_download_tracking.sql"),
        "utf8"
      );
      await pool.query(subscriptionDownloadMigration);
      const customSubscriptionOtpMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "014_custom_subscription_otp.sql"),
        "utf8"
      );
      await pool.query(customSubscriptionOtpMigration);
      const customSubscriptionCompletionMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "015_custom_subscription_completion.sql"),
        "utf8"
      );
      await pool.query(customSubscriptionCompletionMigration);
      const downloadCounterMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "016_download_counter_consistency.sql"),
        "utf8"
      );
      await pool.query(downloadCounterMigration);
      const dailyReportSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "017_daily_report_settings.sql"),
        "utf8"
      );
      await pool.query(dailyReportSettingsMigration);
      const dailyReportSchedulesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "018_daily_report_schedules.sql"),
        "utf8"
      );
      await pool.query(dailyReportSchedulesMigration);
      const orderDownloadIdentityMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "017_order_download_identity.sql"),
        "utf8"
      );
      await pool.query(orderDownloadIdentityMigration);
      const contributorTaxFormsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "022_contributor_tax_forms.sql"),
        "utf8"
      );
      await pool.query(contributorTaxFormsMigration);
      const taxMailSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "023_tax_mail_settings.sql"),
        "utf8"
      );
      await pool.query(taxMailSettingsMigration);
      const taxMailSmtpMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "024_tax_mail_smtp_settings.sql"),
        "utf8"
      );
      await pool.query(taxMailSmtpMigration);
      const blogDraftsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "025_blog_drafts.sql"),
        "utf8"
      );
      await pool.query(blogDraftsMigration);
      const blogAnalyticsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "026_blog_analytics.sql"),
        "utf8"
      );
      await pool.query(blogAnalyticsMigration);
      const contributorCommissionMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "027_contributor_commission_settings.sql"),
        "utf8"
      );
      await pool.query(contributorCommissionMigration);
      const adminLinkScansMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "031_admin_link_scans.sql"),
        "utf8"
      );
      await pool.query(adminLinkScansMigration);
      const disabledAppPagesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "032_disabled_app_pages.sql"),
        "utf8"
      );
      await pool.query(disabledAppPagesMigration);
      const disabledAppLinkRowsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "033_disabled_app_link_rows.sql"),
        "utf8"
      );
      await pool.query(disabledAppLinkRowsMigration);
      const googleSearchConsoleMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "034_google_search_console.sql"),
        "utf8"
      );
      await pool.query(googleSearchConsoleMigration);
      const googleSearchConsolePropertyMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "035_google_search_console_selected_property.sql"),
        "utf8"
      );
      await pool.query(googleSearchConsolePropertyMigration);
      const googleAnalyticsConnectionMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "036_google_analytics_connections.sql"),
        "utf8"
      );
      await pool.query(googleAnalyticsConnectionMigration);
      const redirectRulesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "037_redirect_rules.sql"),
        "utf8"
      );
      await pool.query(redirectRulesMigration);
      const redirectRuleEnabledMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "038_redirect_rule_enabled.sql"),
        "utf8"
      );
      await pool.query(redirectRuleEnabledMigration);
      const productionVideoPreviewsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "039_production_video_previews.sql"),
        "utf8"
      );
      await pool.query(productionVideoPreviewsMigration);
      const privacyPolicySettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "040_privacy_policy_settings.sql"),
        "utf8"
      );
      await pool.query(privacyPolicySettingsMigration);
      const termsAndConditionsSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "041_terms_and_conditions_settings.sql"),
        "utf8"
      );
      await pool.query(termsAndConditionsSettingsMigration);
      const cookiePolicySettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "042_cookie_policy_settings.sql"),
        "utf8"
      );
      await pool.query(cookiePolicySettingsMigration);
      const helpCenterSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "043_help_center_settings.sql"),
        "utf8"
      );
      await pool.query(helpCenterSettingsMigration);
      const developersPageSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "044_developers_page_settings.sql"),
        "utf8"
      );
      await pool.query(developersPageSettingsMigration);
      const partnersPageSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "045_partners_page_settings.sql"),
        "utf8"
      );
      await pool.query(partnersPageSettingsMigration);
      const companyPageContentsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "046_company_page_contents.sql"),
        "utf8"
      );
      await pool.query(companyPageContentsMigration);
      const adminEmailSettingsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "047_admin_email_settings.sql"),
        "utf8"
      );
      await pool.query(adminEmailSettingsMigration);
      const adminEmailOtpVerificationMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "048_admin_email_otp_verification.sql"),
        "utf8"
      );
      await pool.query(adminEmailOtpVerificationMigration);
      console.log("✓ Database migrations completed");
    } catch (err) {
      console.warn("Migration warning:", err.message);
    }

    try {
      const uploaderIdentitySnapshotMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "049_uploader_identity_snapshots.sql"),
        "utf8"
      );
      await pool.query(uploaderIdentitySnapshotMigration);
    } catch (err) {
      console.error("Uploader identity snapshot migration failed:", err.message || err);
      return false;
    }

    try {
      const loginHistoryBackfillMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "050_login_history_backfill.sql"),
        "utf8"
      );
      await pool.query(loginHistoryBackfillMigration);
    } catch (err) {
      console.error("Login history backfill migration failed:", err.message || err);
      return false;
    }

    try {
      const assetUploadGeographyMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "051_asset_upload_geography.sql"),
        "utf8"
      );
      await pool.query(assetUploadGeographyMigration);
    } catch (err) {
      console.error("Asset upload geography migration failed:", err.message || err);
      return false;
    }

    try {
      const contributorUploadHistoryMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "052_contributor_upload_history.sql"),
        "utf8"
      );
      await pool.query(contributorUploadHistoryMigration);
    } catch (err) {
      console.error("Contributor upload history migration failed:", err.message || err);
      return false;
    }

    try {
      const featuredAssetsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "053_featured_assets.sql"),
        "utf8"
      );
      await pool.query(featuredAssetsMigration);
    } catch (err) {
      console.error("Featured assets migration failed:", err.message || err);
      return false;
    }

    try {
      const featuredAssetTimestampMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "054_featured_asset_timestamp.sql"),
        "utf8"
      );
      await pool.query(featuredAssetTimestampMigration);
    } catch (err) {
      console.error("Featured asset timestamp migration failed:", err.message || err);
      return false;
    }

    try {
      const manualTrendingAssetsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "055_manual_trending_assets.sql"),
        "utf8"
      );
      await pool.query(manualTrendingAssetsMigration);
    } catch (err) {
      console.error("Manual trending assets migration failed:", err.message || err);
      return false;
    }

    try {
      const trendingAssetRulesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "056_trending_asset_rules.sql"),
        "utf8"
      );
      await pool.query(trendingAssetRulesMigration);
    } catch (err) {
      console.error("Trending asset rules migration failed:", err.message || err);
      return false;
    }

    try {
      const pauseAutomaticTrendingMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "057_pause_automatic_trending.sql"),
        "utf8"
      );
      await pool.query(pauseAutomaticTrendingMigration);
    } catch (err) {
      console.error("Automatic trending pause migration failed:", err.message || err);
      return false;
    }

    try {
      const upcomingAssetsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "058_upcoming_assets.sql"),
        "utf8"
      );
      await pool.query(upcomingAssetsMigration);
    } catch (err) {
      console.error("Upcoming assets migration failed:", err.message || err);
      return false;
    }

    try {
      const actualDownloadEventsMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "059_actual_download_events.sql"),
        "utf8"
      );
      await pool.query(actualDownloadEventsMigration);
    } catch (err) {
      console.error("Actual download events migration failed:", err.message || err);
      return false;
    }

    try {
      const actualDownloadEventLookupIndexesMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "060_actual_download_event_lookup_indexes.sql"),
        "utf8"
      );
      await pool.query(actualDownloadEventLookupIndexesMigration);
    } catch (err) {
      console.error("Actual download event lookup indexes migration failed:", err.message || err);
      return false;
    }

    try {
      const actualDownloadEventGeographyMigration = fs.readFileSync(
        path.join(__dirname, "migrations", "061_actual_download_event_geography.sql"),
        "utf8"
      );
      await pool.query(actualDownloadEventGeographyMigration);
    } catch (err) {
      console.error("Actual download event geography migration failed:", err.message || err);
      return false;
    }

    const schemaStatus = await checkAssetLifecycleSchema(pool);
    schemaReady = schemaStatus.ready;
    if (!schemaReady) {
      console.error(
        `Required asset upload/lifecycle database schema is incomplete; startup aborted. Missing: ${schemaStatus.missing.join(", ")}. Review and apply migrations 028, 029, and 030 through an approved migration process.`
      );
      return false;
    }

    try {
      const recoveryRoots = assetThumbnails.getLifecycleRecoveryStorageRoots();
      const recovery = await recoverAssetLifecycleOperations(pool, recoveryRoots);
      console.log(`Asset lifecycle recovery finished: ${recovery.recovered} recovered, ${recovery.failed} pending.`);
      if (recovery.failed > 0) {
        console.warn('Some asset lifecycle operations remain pending because their required local storage is unavailable or unsafe.');
      }
      const uploadStagingCleanup = await cleanupAbandonedUploadStaging({
        assetRoot: assetThumbnails.getOriginalAssetStorageRoot(),
        configuredAssetRoot: assetStorageConnections.getConfiguredStorageRoots().assetsRoot,
      });
      const expiredChunkSessions = await cleanupExpiredChunkUploads(
        assetThumbnails.getOriginalAssetStorageRoot()
      );
      if (expiredChunkSessions > 0) {
        console.log(`Removed ${expiredChunkSessions} expired chunked upload session(s).`);
      }
      if (uploadStagingCleanup.removed > 0) {
        console.log(`Removed ${uploadStagingCleanup.removed} abandoned upload staging directory(s).`);
      }
      if (uploadStagingCleanup.pending.length > 0) {
        console.warn(
          `Some upload staging entries need manual review: ${uploadStagingCleanup.pending.join('; ')}`
        );
      }
    } catch (error) {
      console.error("Asset lifecycle recovery could not start:", error);
      return false;
    }

    // Detect processors
    console.log("\nDetecting thumbnail processors...");
    const detector = new ProcessorDetector();
    const detectionResults = await detector.runAllDetections();
    await detector.saveDetectionResults(detectionResults);
    await detector.printStatusTable();

    // Initialize thumbnail queue
    console.log("\nInitializing thumbnail processing queue...");
    const queueInitialized = await thumbnailQueue.initialize();
    if (!queueInitialized) {
      console.warn("⚠ Thumbnail queue initialization failed. Background processing disabled.");
    } else {
      const pendingUploads = await pool.query(
        `SELECT id, uploaded_by, filename, file_size, upload_request_id,
                upload_content_sha256, upload_file_device, upload_file_inode
         FROM images
         WHERE status = 'upload_processing'
         ORDER BY id`
      );
      const uploadAssetRoot = assetThumbnails.getLifecycleRecoveryStorageRoots().assetRoot;
      let requeuedCount = 0;
      if (!uploadAssetRoot && pendingUploads.rows.length > 0) {
        console.warn(
          `${pendingUploads.rows.length} interrupted uploads remain pending because this machine has no configured original-asset root.`
        );
      }
      for (const image of pendingUploads.rows) {
        if (!uploadAssetRoot) continue;
        try {
          if (image.upload_request_id) {
            const relativePath = assetThumbnails.normalizeStoredFilename(image.filename);
            const verified = await inspectExistingUpload(uploadAssetRoot, relativePath, {
              device: image.upload_file_device,
              inode: image.upload_file_inode,
              size: Number(image.file_size),
              sha256: image.upload_content_sha256,
            });
            if (!verified) {
              const message = "Original upload is missing; retry the same upload request to resume safely.";
              await pool.query(
                `UPDATE images SET upload_error = $1 WHERE id = $2 AND status = 'upload_processing'`,
                [message, image.id]
              );
              console.warn(`Interrupted upload ${image.id} remains pending: ${message}`);
              continue;
            }
          }
          await thumbnailQueue.queueAssetThumbnailJob(image.id, image.uploaded_by);
          requeuedCount += 1;
        } catch (error) {
          console.error(
            `Could not requeue interrupted upload ${image.id}; it remains pending for recovery:`,
            error
          );
          await pool.query(
            `UPDATE images SET upload_error = $1 WHERE id = $2 AND status = 'upload_processing'`,
            [String(error.message || error).slice(0, 4000), image.id]
          ).catch((recordError) => {
            console.error(`Could not persist recovery detail for upload ${image.id}:`, recordError);
          });
        }
      }
      if (requeuedCount > 0) {
        console.log(`Requeued ${requeuedCount} verified interrupted asset upload(s).`);
      }
    }

    console.log("\n========== THUMBNAIL SYSTEM READY ==========\n");
    return schemaReady;
  } catch (err) {
    console.error("Thumbnail system initialization error:", err);
    return schemaReady;
  }
}

/* Mount admin thumbnail routes */
app.use("/", adminThumbnailRoutes);
app.use("/", createThumbnailGenerationSettingsRouter({ verifyAdmin }));

/* Central messaging, notifications, activity, and automation APIs */
app.use("/api/messages", createMessagingRouter(pool, authenticateToken, verifyAdmin));

/* ----------- GRACEFUL SHUTDOWN ----------- */

const shutdownHandlers = [];
let emailQueueWorker = null;
let emailLogCleanupTimer = null;
let authSessionCleanupTimer = null;
let emailLogCleanupRunning = false;

const runEmailLogCleanup = async () => {
  if (emailLogCleanupRunning) return;
  emailLogCleanupRunning = true;
  try {
    const { processDueEmailLogClearJobs } = require('./email/logClear');
    const result = await processDueEmailLogClearJobs({ poolRef: pool, now: new Date() });
    if (result.completed) {
      console.log(`Cleared ${result.deletedCount} email log(s) from the saved cleanup snapshot.`);
    }
  } catch (error) {
    console.error('Email log cleanup worker failed:', error);
  } finally {
    emailLogCleanupRunning = false;
  }
};

const runAuthSessionCleanup = async () => {
  try {
    const removed = await cleanupExpiredAuthSessions();
    if (removed > 0) {
      console.log(`Expired ${removed} inactive authentication session(s).`);
    }
  } catch (error) {
    console.error("Authentication session cleanup failed:", error.message || error);
  }
};

process.on("SIGINT", async () => {
  console.log("\n\nShutting down gracefully...");
  try {
    if (emailLogCleanupTimer) clearInterval(emailLogCleanupTimer);
    if (authSessionCleanupTimer) clearInterval(authSessionCleanupTimer);
    await linksScanner.close();
    await thumbnailQueue.shutdown();
    await emailQueueWorker?.close();
  } catch (err) {
    console.error("Error during queue shutdown:", err);
  }
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("\n\nShutting down gracefully...");
  try {
    if (emailLogCleanupTimer) clearInterval(emailLogCleanupTimer);
    if (authSessionCleanupTimer) clearInterval(authSessionCleanupTimer);
    await linksScanner.close();
    await thumbnailQueue.shutdown();
    await emailQueueWorker?.close();
  } catch (err) {
    console.error("Error during queue shutdown:", err);
  }
  process.exit(0);
});

/* ---------------- SERVER ---------------- */

const PORT = process.env.PORT || 5000;
const trendingAssetsScheduler = createTrendingAssetsScheduler({ pool });

async function backfillFavoriteActivityEvents() {
  const result = await pool.query(`
    INSERT INTO activity_events (
      event_type,
      user_id,
      user_role,
      asset_id,
      description,
      metadata,
      success,
      created_at
    )
    SELECT
      'ASSET_FAVORITED',
      f.user_id,
      u.role,
      f.image_id,
      'Asset added to favorites',
      jsonb_build_object('source', 'favorites', 'favorite_id', f.id),
      TRUE,
      f.created_at
    FROM favorites f
    LEFT JOIN users u ON u.id = f.user_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM activity_events ae
      WHERE ae.event_type = 'ASSET_FAVORITED'
        AND ae.asset_id = f.image_id
        AND ae.user_id = f.user_id
        AND (
          ae.metadata->>'favorite_id' = f.id::text
          OR ae.created_at = f.created_at
        )
    )
  `);
  if (result.rowCount > 0) {
    console.log(`Backfilled ${result.rowCount} existing favorite activity event(s).`);
  }
}

if (require.main === module) {
  (async () => {
    try {
      await ensureLoginLocationEventsTable();
      await ensureAuthSessionsTable();
    } catch (error) {
      console.error("Failed to initialize authentication and location storage on startup:", error.message || error);
      process.exitCode = 1;
      return;
    }

    const thumbnailSystemReady = await initializeThumbnailSystem();
    if (!thumbnailSystemReady) {
      console.error("Server startup aborted because thumbnail system initialization failed.");
      process.exitCode = 1;
      return;
    }
    trendingAssetsScheduler.start();
    await runEmailLogCleanup();
    emailLogCleanupTimer = setInterval(runEmailLogCleanup, 15 * 1000);
    emailLogCleanupTimer.unref();
    authSessionCleanupTimer = setInterval(runAuthSessionCleanup, 60 * 1000);
    authSessionCleanupTimer.unref();
    const chunkSessionCleanupTimer = setInterval(() => {
      cleanupExpiredChunkUploads(assetThumbnails.getOriginalAssetStorageRoot())
        .then((removed) => {
          if (removed > 0) console.log(`Removed ${removed} expired chunked upload session(s).`);
        })
        .catch((error) => {
          console.error("Could not clean expired chunked upload sessions:", error);
        });
    }, 60 * 60 * 1000);
    chunkSessionCleanupTimer.unref();
    try {
          await backfillFavoriteActivityEvents();
    } catch (error) {
          console.error("Could not backfill existing favorite activity events:", error.message || error);
    }
    emailQueueWorker = startEmailWorker();
    app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
  })();
}

module.exports = {
  app,
  buildMyUploadsQuery,
  buildAccountStatusNotificationMessage,
  summarizeContributorDownloadWindowCounts,
};

// Mount email admin routes (settings, templates, verify, send-test)
try {
  const emailRoutes = require('./email/routes');
  app.use('/admin/email', emailRoutes);
} catch (err) {
  console.error('Failed to mount email routes', err);
}

// Mount restore admin routes (upload, analyze, restore items)
try {
  app.locals.pool = pool;
  app.locals.JWT_SECRET = JWT_SECRET;
  app.use('/admin/restore', verifyAdmin, restoreRoutes);
} catch (err) {
  console.error('Failed to mount restore routes', err);
}

app.use("/admin/visitor-logs", createVisitorLogsRouter({ pool, verifyAdmin }));
app.use("/admin/analytics/assets", createAnalyticsAssetsRouter({
  pool,
  verifyAdmin,
  getAnalyticsDateClause,
  runTrendingAssetsNow: () => trendingAssetsScheduler.runNow()
}));
app.use("/admin/analytics/downloads", createAnalyticsHourlyDownloadsRouter({ pool, verifyAdmin }));

// Mount order management admin routes
try {
  registerOrderRoutes(app, pool, verifyAdmin, authenticateToken);
} catch (err) {
  console.error('Failed to mount order routes', err);
}

if (process.env.NODE_ENV === "production") {
  app.use(express.static(FRONTEND_BUILD_PATH));
  app.use((req, res, next) => {
    if (
      req.method !== "GET" ||
      !acceptsHtmlDocument(req) ||
      req.path === "/api" ||
      req.path.startsWith("/api/") ||
      path.extname(req.path)
    ) {
      return next();
    }

    return res.sendFile(FRONTEND_INDEX_PATH);
  });
}
