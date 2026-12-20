import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import axios from "axios";
import FloatingAuth from "./components/FloatingAuth";
import AppRoutes from "./components/AppRoutes";
import { PromotionalBannerPlacements } from "./components/PromotionalBannerExperience";
import useNotifications from "./hooks/useNotifications";
import useNotificationLoader from "./hooks/useNotificationLoader";
import useProfile from "./hooks/useProfile";
import AppHeader from "./components/AppHeader";
import { normalizeRole } from "./utils/role";
import Footer from "./components/Footer";
import useHeroStats from "./hooks/useHeroStats";
import useImageActions from "./hooks/useImageActions";
import useContributorNavigation from "./hooks/useContributorNavigation";
import useLeaderboard from "./hooks/useLeaderboard";
import useImages from "./hooks/useImages";
import useDashboard from "./hooks/useDashboard";
import useContributorStats from "./hooks/useContributorStats";
import useEarnings from "./hooks/useEarnings";
import useTrendingKeywords from "./hooks/useTrendingKeywords";
import useFilteredImages from "./hooks/useFilteredImages";
import useDashboardImages from "./hooks/useDashboardImages";
import useContributorPageStats from "./hooks/useContributorPageStats";
import useContributorPopup from "./hooks/useContributorPopup";
import useImageNavigation from "./hooks/useImageNavigation";
import useKeyboardNavigation from "./hooks/useKeyboardNavigation";
import "react-toastify/dist/ReactToastify.css";
import { ToastContainer, toast } from "react-toastify";
import { applyTheme, getInitialDarkMode } from "./utils/theme";
import { WATCH_CONFIG_STORAGE_KEY, DEFAULT_WATCH_CONFIG } from "./utils/watchConfigOptions";
import { getStoredExploreFilterState, saveExploreFilterState } from "./utils/exploreFilters";
import { AUTH_BUSY_START, AUTH_BUSY_END } from "./utils/authBusyEvents";
import {
  consumeLoginRefreshToast,
  hasLoginSecurityResume,
} from "./utils/loginSecurityResume";
import {
  BACKEND_REQUEST_FINISHED,
  BACKEND_REQUEST_STARTED,
  getPendingBackendRequestCount,
} from "./utils/backendRequestLoading";
import { getEffectiveAuthToken } from "./utils/authSession";
import { API_BASE_URL } from "./utils/apiBaseUrl";
import { installGoogleAnalyticsTags } from "./utils/googleAnalyticsTag";
import { getOrCreateVisitorId } from "./utils/visitorId";
import { requestBrowserLocation } from "./utils/browserLocation";
import { useStartupReadiness } from "./startup/StartupReadinessProvider";

const BACKEND_LOADING_OVERLAY_DELAY_MS = 800;

function App() {
  const loc = useLocation();
  const location = loc || (typeof window !== 'undefined' ? window.location : { search: '', pathname: '/' });
  const { auth, branding, reportResource, retryKey, routeId } = useStartupReadiness();
  const isCatalogRoute =
    location.pathname === "/" ||
    location.pathname === "/home" ||
    location.pathname === "/search" ||
    ["/photos", "/vectors", "/psd", "/psds", "/videos", "/templates"].includes(location.pathname) ||
    /^\/explore(?:\/\d+)?$/.test(location.pathname);
  const isMarketplaceFilterRoute =
    isCatalogRoute && location.pathname !== "/" && location.pathname !== "/home";
  const isDashboardRoute = ["/dashboard", "/customer", "/contributor"].includes(location.pathname);
  const dashboardReadinessRouteId = isDashboardRoute ? routeId : "";
  const isStartTaxFormPage = location.pathname === "/dashboard" && new URLSearchParams(location.search).get("tab") === "starttaxform";
  const adminBasePath = "/asdfghjkl_a_qwertyuiop_d_zxcvbnm_m_qwertyuiop_i_asdfghjkl_n_zxcvbnm";
  const isBlankSeoPage = [
    `${adminBasePath}/google_analytics`,
  ].includes(location.pathname);

  const [authVersion, setAuthVersion] = useState(0);
  const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
  const username = typeof window !== "undefined" ? localStorage.getItem("username") || "" : "";

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleAuthChanged = () => {
      setAuthVersion((value) => value + 1);
    };

    window.addEventListener("auth-changed", handleAuthChanged);
    return () => window.removeEventListener("auth-changed", handleAuthChanged);
  }, []);

  const [userRole, setUserRole] = useState(() => {
    if (typeof window === "undefined") return "";
    return normalizeRole(localStorage.getItem("userRole") || "");
  });
  const [userPermissions, setUserPermissions] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem("userPermissions") || "{}");
    } catch (err) {
      return {};
    }
  });
  const [watchConfig, setWatchConfig] = useState(DEFAULT_WATCH_CONFIG);
  const [liveTime, setLiveTime] = useState(new Date());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextUserRole = normalizeRole(localStorage.getItem("userRole") || "");
    if (nextUserRole) {
      setUserRole(nextUserRole);
    }
  }, [authVersion]);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [authBusyType, setAuthBusyType] = useState("");
  const [isBackendBusy, setIsBackendBusy] = useState(false);

  const apiBaseUrl = API_BASE_URL;

  useProfile(setUserRole, setUserPermissions, {
    sessionResolved: auth.status === "authenticated" || auth.status === "anonymous",
    authStatus: auth.status,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextTitle = branding?.topTab || branding?.browserTabTitle || "GFXunlimit";
    document.title = nextTitle;
  }, [branding]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBusyStart = (event) => {
      setAuthBusyType(event?.detail?.type || "login");
      setIsAuthBusy(true);
    };
    const handleBusyEnd = () => {
      setIsAuthBusy(false);
      setAuthBusyType("");
    };

    window.addEventListener(AUTH_BUSY_START, handleBusyStart);
    window.addEventListener(AUTH_BUSY_END, handleBusyEnd);

    return () => {
      window.removeEventListener(AUTH_BUSY_START, handleBusyStart);
      window.removeEventListener(AUTH_BUSY_END, handleBusyEnd);
    };
  }, []);

  useEffect(() => {
    let pendingRequests = getPendingBackendRequestCount();
    let showLoaderTimeout = null;
    if (pendingRequests > 0) {
      showLoaderTimeout = window.setTimeout(() => {
        showLoaderTimeout = null;
        if (pendingRequests > 0) setIsBackendBusy(true);
      }, BACKEND_LOADING_OVERLAY_DELAY_MS);
    }

    const handleRequestStarted = (event) => {
      pendingRequests = event.detail?.pendingRequests ?? pendingRequests + 1;
      if (pendingRequests > 0 && showLoaderTimeout === null) {
        showLoaderTimeout = window.setTimeout(() => {
          showLoaderTimeout = null;
          if (pendingRequests > 0) setIsBackendBusy(true);
        }, BACKEND_LOADING_OVERLAY_DELAY_MS);
      }
    };
    const handleRequestFinished = (event) => {
      pendingRequests = event.detail?.pendingRequests ?? Math.max(0, pendingRequests - 1);
      if (pendingRequests === 0) {
        if (showLoaderTimeout !== null) {
          window.clearTimeout(showLoaderTimeout);
          showLoaderTimeout = null;
        }
        setIsBackendBusy(false);
      }
    };

    window.addEventListener(BACKEND_REQUEST_STARTED, handleRequestStarted);
    window.addEventListener(BACKEND_REQUEST_FINISHED, handleRequestFinished);
    return () => {
      if (showLoaderTimeout !== null) window.clearTimeout(showLoaderTimeout);
      window.removeEventListener(BACKEND_REQUEST_STARTED, handleRequestStarted);
      window.removeEventListener(BACKEND_REQUEST_FINISHED, handleRequestFinished);
    };
  }, []);

/* =========================================
   IMAGE DATA
========================================= */
  const [images, setImages] = useState([]);
  
  const [leaderboard, setLeaderboard] =
  useState([]);
  const heroStats = useHeroStats({
    reportResource,
    retryKey,
    routeId: location.pathname === "/" || location.pathname === "/home" ? routeId : "",
  });
useEffect(() => {
  if (process.env.NODE_ENV === "test") return;

  const visitorId = getOrCreateVisitorId();
  if (!visitorId) {
    console.warn("Unable to create a persistent visitor ID; unique visitor analytics may be incomplete.");
  }
  requestBrowserLocation({
    enableHighAccuracy: false,
    timeout: 5000,
    maximumAge: 60_000,
  }).then((browserLocation) => axios.post(
    `${API_BASE_URL}/track-visitor`,
    {
      visitedUrl: window.location.href,
      visitorId,
      browserLocation: browserLocation
        ? { latitude: browserLocation.latitude, longitude: browserLocation.longitude }
        : null
    }
  )).catch((error) => {
    console.warn("Unable to record visitor analytics", error?.message || error);
  });

}, []);
/* =========================================
   NOTIFICATIONS
========================================= */
  const [notifications, setNotifications] = useState([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const {
  notifySuccess,
  notifyError,
  clearAllNotifications,
} = useNotifications(
  setNotifications,
  setNotificationCount
);

const [showNotifications, setShowNotifications] = useState(false);

  /* =========================================
   AUTHENTICATION
========================================= */
  const [showLoginModal, setShowLoginModal] = useState(() => hasLoginSecurityResume());
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinModalAccountType, setJoinModalAccountType] = useState("");

  useEffect(() => {
    const message = consumeLoginRefreshToast();
    if (message) toast.error(message);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = localStorage.getItem(WATCH_CONFIG_STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setWatchConfig(parsed);
        }
      } catch (err) {
        console.error('Invalid watch config', err);
      }
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setLiveTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let tagWasUpdated = false;

    const installTags = (tagSettings) => {
      try {
        installGoogleAnalyticsTags(tagSettings);
      } catch (error) {
        console.error("Unable to install Google Analytics tags", error);
      }
    };

    const handleTagUpdated = (event) => {
      tagWasUpdated = true;
      installTags(event.detail);
    };
    window.addEventListener("google-analytics-tag-updated", handleTagUpdated);

    axios.get(`${API_BASE_URL}/google-analytics/tag`)
      .then(({ data }) => {
        if (active && !tagWasUpdated) installTags(data);
      })
      .catch((error) => {
        if (active) console.error("Unable to load Google Analytics tag settings", error);
      });

    return () => {
      active = false;
      window.removeEventListener("google-analytics-tag-updated", handleTagUpdated);
    };
  }, []);


  /* =========================================
   GALLERY
========================================= */
  const [search, setSearch] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("type") || "";
  });
  const initialExploreFilterState = getStoredExploreFilterState();
  const [selectedCategory, setSelectedCategory] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const categoryParam = params.get("category") || initialExploreFilterState.category;
    return categoryParam;
  });
  const [selectedCollection, setSelectedCollection] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const collectionParam = params.get("collection") || initialExploreFilterState.collection;
    return collectionParam;
  });

  const [selectedImage, setSelectedImage] =
    useState(null);
    const {
  likeImage: hookLikeImage,
  addFavorite: hookAddFavorite,
  downloadImage: hookDownloadImage,
  shareImage: hookShareImage,
} = useImageActions({
  images,
  setImages,
  selectedImage,
  setSelectedImage,
  notifySuccess,
  notifyError,
});

/* =========================================
   CONTRIBUTOR
========================================= */
    const [selectedContributor, setSelectedContributor] =
  useState(null);
  const {
  viewContributorPage,
} = useContributorNavigation();
    const [relatedImages, setRelatedImages] =
  useState([]);
/*******************************************
   UI SETTINGS
********************************************/
  const [darkMode, setDarkMode] = useState(getInitialDarkMode);
  const [exploreFiltersOpen, setExploreFiltersOpen] = useState(false);

  useEffect(() => {
    setExploreFiltersOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    applyTheme(darkMode);
  }, [darkMode]);

  const [sortType, setSortType] = useState("newest");
  const [resultsPerPage, setResultsPerPage] = useState(50);

  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const explorePageMatch = /^\/explore(?:\/(\d+))?$/.exec(location.pathname);
  const explorePageNumber = explorePageMatch ? Number(explorePageMatch[1] || 1) : null;
  const effectiveCurrentPage = explorePageNumber ?? currentPage;
  const isExplorePage = Boolean(explorePageMatch);

  const [totalPages, setTotalPages] = useState(1);
  const [totalImages, setTotalImages] = useState(0);
  const [totalLikes, setTotalLikes] = useState(0);
  const [totalDownloads, setTotalDownloads] = useState(0);
  const [totalViews, setTotalViews] = useState(0);

const imagesPerPage = resultsPerPage;
useLeaderboard(
  isExplorePage ? 1 : effectiveCurrentPage,
  setLeaderboard
);
const {
  fetchImages,
  fetchSingleImage,
  loadMoreImages,
  hasMore: hasMoreImages,
  loadingMore: loadingMoreImages,
  loadMoreError: loadMoreImagesError,
} = useImages({
  currentPage: effectiveCurrentPage,
  totalPages,
  setCurrentPage,
  imagesPerPage,
  images,
  setImages,
  setLoading,
  setTotalImages,
  setTotalLikes,
  setTotalDownloads,
  setTotalViews,
  setTotalPages,
  setSelectedImage,
  setRelatedImages,
  selectedCategory,
  selectedCollection,
  search,
  sortType,
  isExplorePage,
  reportResource,
  readinessRouteId: isCatalogRoute ? routeId : "",
  readinessEnabled: isCatalogRoute,
  retryKey,
});
  /* =========================================
   DASHBOARD
========================================= */
  const {
  dashboardStats,
} = useDashboard({
  reportResource,
  readinessRouteId: dashboardReadinessRouteId,
  readinessEnabled: isDashboardRoute,
  retryKey,
});
  const [earningsStats, setEarningsStats] =
  useState({
    total_earnings: 0,
    total_downloads: 0,
    total_images: 0
  });
const {
  contributorRank,
  nextRank,
  maxUploads,
  contributorLevel,
  avgDownloadsPerImage,
  likeRate,
  viewDownloadRate,
  reputationScore,
  reputationTier,
  rawScore,
  monthsOld,
} = useContributorStats(
  dashboardStats
);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const nextSearch = params.get("type") || "";
    const nextQueryCategory = params.get("category");
    const nextQueryCollection = params.get("collection");
    const routeCollectionMap = {
      "/photos": "Photos",
      "/vectors": "Vectors",
      "/psds": "Psd",
      "/psd": "Psd",
      "/videos": "Videos",
      "/templates": "Templates",
    };

    const routeCollection = routeCollectionMap[location.pathname];

    setSearch(nextSearch);

    if (nextQueryCategory) {
      setSelectedCategory(nextQueryCategory);
    } else {
      setSelectedCategory("All");
    }

    if (nextQueryCollection) {
      setSelectedCollection(nextQueryCollection);
    } else if (routeCollection) {
      setSelectedCollection(routeCollection);
    } else {
      setSelectedCollection("All");
    }
  }, [location.search, location.pathname]);

  useEffect(() => {
    saveExploreFilterState({ category: selectedCategory, collection: selectedCollection });
  }, [selectedCategory, selectedCollection]);

  useEarnings({
  token,
  setEarningsStats,
    reportResource,
    readinessRouteId: dashboardReadinessRouteId,
    readinessEnabled: isDashboardRoute,
    retryKey,
  });

  

useNotificationLoader({
  setNotifications,
  setNotificationCount,
});
const trendingKeywords = useTrendingKeywords();

  /* DOWNLOAD IMAGE */

/* SHARE IMAGE */
const filteredImages = useFilteredImages({
  images,
  search,
  selectedCategory,
  selectedCollection,
  sortType,
});
const {
  featuredImages,
  topImage,
} = useDashboardImages(images);

  const [serverTrendingImages, setServerTrendingImages] = useState([]);
  const [featuredImageIds, setFeaturedImageIds] = useState([]);

  useEffect(() => {
    setFeaturedImageIds(
      Array.isArray(featuredImages)
        ? featuredImages.map((image) => String(image.id))
        : []
    );
  }, [featuredImages]);

  const featuredImageIdSet = new Set(featuredImageIds.map(String));
  const nonOverlappingTrendingImages = serverTrendingImages.filter(
    (image) => !featuredImageIdSet.has(String(image.id))
  );

  useEffect(() => {
    const fetchTrending = async () => {
      try {
        const res = await axios.get(
          `${API_BASE_URL}/images/trending?limit=5`
        );
        setServerTrendingImages(res.data || []);
      } catch (err) {
        console.error("Failed to load server trending images", err);
      }
    };

    fetchTrending();
  }, []);
  
  const {
  contributorPageImages,
  contributorPageLikes,
  contributorPageViews,
  contributorPageDownloads,
  estimatedEarnings,
  contributorEarnings,
  monthlyEarnings,
  topContributorImages,
  topEarningImage,
  contributorBadge,
  nextLevel,
  progress,
  targetDownloads,
} = useContributorPageStats(
  images,
  viewContributorPage
);
  
  const {
  contributorImages,
  contributorLikes,
  contributorViews,
  contributorDownloads,
  contributorBestImage,
} = useContributorPopup(
  images,
  selectedContributor
);

  const {
  goToNextImage,
  goToPreviousImage,
} = useImageNavigation({
  filteredImages,
  selectedImage,
  fetchSingleImage,
});

  useKeyboardNavigation({
  selectedImage,
  setSelectedImage,
  goToNextImage,
  goToPreviousImage,
  filteredImages,
});
const homePageProps = {
  darkMode,
  username,
  totalImages,
  images,
  trendingKeywords,
  setSearch,
  setShowJoinModal,
  setJoinModalAccountType,
  heroStats,
  contributorRank,
  contributorLevel,
  topImage,
  featuredImages,
  trendingImages: nonOverlappingTrendingImages,
  fetchSingleImage,
  onFeaturedImageIdsLoaded: setFeaturedImageIds,
  leaderboard,
  contributorPageImages,
  contributorPageLikes,
  contributorPageViews,
  contributorPageDownloads,
  estimatedEarnings,
  topContributorImages,
  contributorBadge,
  topEarningImage,
  nextLevel,
  progress,
  targetDownloads,
  contributorEarnings,
  monthlyEarnings,
  setCurrentPage,
  setSortType,
  branding,
};
const galleryProps = {
  search,
  setSearch,
  setCurrentPage,
  sortType,
  setSortType,
  selectedCategory,
  setSelectedCategory,
  selectedCollection,
  setSelectedCollection,
  allImages: images,
  totalImages,
  resultsPerPage,
  setResultsPerPage,
};
const containerProps = {
  loading,
  filteredImages,
  currentPage: effectiveCurrentPage,
  totalPages,
  loadMoreImages,
  hasMoreImages,
  loadingMoreImages,
  loadMoreImagesError,
  totalImages,
  setCurrentPage,
  selectedImage,
  setSelectedImage,
  darkMode,
  relatedImages,
  fetchSingleImage,
  goToPreviousImage,
  goToNextImage,
  likeImage: hookLikeImage,
  addFavorite: hookAddFavorite,
  downloadImage: hookDownloadImage,
  shareImage: hookShareImage,
};
const popupProps = {
  selectedContributor,
  setSelectedContributor,
  contributorImages,
  contributorLikes,
  contributorViews,
  contributorDownloads,
  contributorBestImage,
};
  
  return (

    <div
      className="app-shell"
      style={{
        background: darkMode
          ? "#121212"
          : "#f5f5f5",
        minHeight: "100vh",
        color: darkMode
          ? "white"
          : "black",
        position: "relative",
      }}
    >

{/*
<HomePage
  totalImages={totalImages}
  totalLikes={totalLikes}
  totalDownloads={totalDownloads}
  totalViews={totalViews}

  dashboardStats={dashboardStats}
  setActivePage={setActivePage}

  search={search}
  setSearch={setSearch}
    featuredImages={featuredImages}
    trendingImages={trendingImages}
    leaderboard={leaderboard}
  darkMode={darkMode}
  fetchSingleImage={fetchSingleImage}

  
/>
*/}

      <AppHeader
  showNotifications={showNotifications}
  setShowNotifications={setShowNotifications}
  notificationCount={notificationCount}
  setNotificationCount={setNotificationCount}
  setShowLoginModal={setShowLoginModal}
  setShowJoinModal={setShowJoinModal}
  showLoginModal={showLoginModal}
  showJoinModal={showJoinModal}
  joinModalAccountType={joinModalAccountType}
  setJoinModalAccountType={setJoinModalAccountType}
  darkMode={darkMode}
  notifications={notifications}
  clearAllNotifications={clearAllNotifications}
  setDarkMode={setDarkMode}
  showExploreFiltersToggle={isMarketplaceFilterRoute}
  exploreFiltersOpen={exploreFiltersOpen}
  setExploreFiltersOpen={setExploreFiltersOpen}
  userRole={userRole}
  userPermissions={userPermissions}
  earningsStats={earningsStats}
  setSearch={setSearch}
  setCurrentPage={setCurrentPage}
  setSortType={setSortType}
  setSelectedCategory={setSelectedCategory}
  setSelectedCollection={setSelectedCollection}
/>

      <PromotionalBannerPlacements
        userRole={auth.status === "authenticated" ? auth.role || userRole : auth.status === "anonymous" ? "" : userRole}
        authStatus={auth.status}
        pathname={location.pathname}
      />

      {!isBlankSeoPage && isAuthBusy && (
        <div
          data-testid="auth-loading-overlay"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(17, 24, 39, 0.34)",
            backdropFilter: "blur(7px)",
            WebkitBackdropFilter: "blur(7px)",
            zIndex: 99999,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            pointerEvents: "all",
          }}
        >
          {isAuthBusy && authBusyType === "logout" ? (
            branding?.favicon || branding?.logo ? (
              <img
                src={`${apiBaseUrl}${branding.favicon || branding.logo}`}
                alt="Brand icon"
                style={{
                  width: "120px",
                  height: "120px",
                  objectFit: "contain",
                }}
              />
            ) : (
              <span
                style={{
                  color: "#f8fafc",
                  fontSize: "42px",
                  fontWeight: 900,
                  fontFamily: "Inter, Arial, sans-serif",
                }}
              >
                G
              </span>
            )
          ) : branding?.logo ? (
            <img
              src={`${apiBaseUrl}${branding.logo}`}
              alt="Brand logo"
              style={{
                width: "140px",
                height: "140px",
                objectFit: "contain",
                animation: "authBusyLoginLogoPulse 2s ease-in-out infinite",
              }}
            />
          ) : branding?.favicon ? (
            <img
              src={`${apiBaseUrl}${branding.favicon}`}
              alt="Brand icon"
              style={{
                width: "140px",
                height: "140px",
                objectFit: "contain",
              }}
            />
          ) : (
            <span
              style={{
                color: "#f8fafc",
                fontSize: "48px",
                fontWeight: 900,
                fontFamily: "Inter, Arial, sans-serif",
              }}
            >
              G
            </span>
          )}
        </div>
      )}

      {!isBlankSeoPage && isBackendBusy && !isAuthBusy && (
        <div
          className="backend-request-indicator"
          role="status"
          aria-label="Loading data from the server"
          data-testid="backend-loading-indicator"
        >
          <span className="backend-request-indicator__spinner" aria-hidden="true" />
          <span>Working with server...</span>
        </div>
      )}

     <AppRoutes
  username={username}
  darkMode={darkMode}
  exploreFiltersOpen={exploreFiltersOpen}
  setExploreFiltersOpen={setExploreFiltersOpen}
  userRole={userRole}
  userPermissions={userPermissions}
  reportResource={reportResource}
  readinessRouteId={location.pathname.startsWith("/asset/") ? routeId : ""}
  retryKey={retryKey}
  fetchImages={fetchImages}
  homeSectionProps={{
    homePageProps,
    galleryProps,
    containerProps,
    popupProps,
  }}
  dashboardProps={{
    username,
    contributorRank,
    contributorLevel,
    reputationScore,
    rawScore,
    reputationTier,
    monthsOld,
    dashboardStats,
    maxUploads,
    nextRank,
    contributorBadge,
    earningsStats,
    avgDownloadsPerImage,
    likeRate,
    viewDownloadRate,
    darkMode,
    branding,
  }}
/>

<ToastContainer
  position="top-right"
  autoClose={3000}
  hideProgressBar={false}
  newestOnTop={true}
  closeOnClick={true}
  pauseOnHover={true}
  draggable={true}
  theme={darkMode ? "dark" : "light"}
/>
      {!isBlankSeoPage && (
        <FloatingAuth
          darkMode={darkMode}
          setShowLoginModal={setShowLoginModal}
          setShowJoinModal={setShowJoinModal}
        />
      )}
      <Footer
  onOpenLogin={() => setShowLoginModal(true)}
  onOpenJoin={(type) => {
    setJoinModalAccountType(type);
    setShowJoinModal(true);
  }}
  isLoggedIn={Boolean(token)}
      />

        {(!isBlankSeoPage || location.pathname === `${adminBasePath}/google_analytics`) && <div
        className="world-clock-bar"
        style={{
          marginTop: "24px",
          padding: "20px",
          background: darkMode ? "#0b1220" : "#f8fafc",
          borderTop: darkMode ? "1px solid rgba(255,255,255,0.06)" : "1px solid rgba(15,23,42,0.08)",
          display: "flex",
          justifyContent: "center",
          alignItems: "stretch",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        {watchConfig.map((watch) => (
          <div
            key={watch.label}
            style={{
              minWidth: "min(160px, 100%)",
              flex: "1 1 160px",
              maxWidth: "220px",
              padding: "16px",
              borderRadius: "18px",
              background: darkMode ? "rgba(255,255,255,0.04)" : "#ffffff",
              border: darkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(15,23,42,0.08)",
              boxShadow: darkMode ? "0 18px 48px rgba(0,0,0,0.18)" : "0 18px 48px rgba(15,23,42,0.08)",
              color: darkMode ? "#f8fafc" : "#0f172a",
              textAlign: "center",
              whiteSpace: "nowrap",
            }}
          >
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "8px", marginBottom: "10px", fontSize: "clamp(0.58rem, 0.96vw, 0.66rem)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: darkMode ? "#9ca3af" : "#64748b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span>{watch.flag}</span>
              <span>{watch.label}</span>
            </div>
            <div style={{ fontSize: "clamp(0.82rem, 1.45vw, 1.2rem)", fontWeight: 800, marginBottom: "6px", lineHeight: 1.2, whiteSpace: "nowrap" }}>
              {liveTime.toLocaleTimeString("en-US", {
                timeZone: watch.timezone,
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
              })}
            </div>
            <div style={{ fontSize: "clamp(0.60rem, 0.88vw, 0.68rem)", fontWeight: 600, color: darkMode ? "#cbd5e1" : "#475569", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {liveTime.toLocaleDateString("en-US", {
                timeZone: watch.timezone,
                weekday: "short",
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </div>
          </div>
        ))}
      </div>}
    </div>

  );

}

export default App;