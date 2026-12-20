import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useEffect, useRef, useState } from "react";
import { getSingleImage } from "../services/api";
import axios from "axios";
import { getRelatedImages, likeImageRequest, viewImageRequest, addFavoriteRequest, shareImageRequest } from "../services/imageService";
import { saveCartItems } from "../utils/cartPersistence";
import {
  getAssetThumbnailUrl,
  getAssetPreviewUrl,
  getAssetSourceUrl,
} from "../utils/assetPreview";
import { getDownloadLocationHeaders } from "../utils/browserLocation";
import { getAssetSourceDimensions } from "../utils/assetDimensions";
import {
  useStartupReadiness,
  useUpcomingAssetStatus,
} from "../startup/StartupReadinessProvider";
import AssetWatermark from "../components/AssetWatermark";
import "./AssetPage.css";

const MAX_PREVIEW_HEIGHT = 432;
const VIDEO_FILE_EXTENSION_PATTERN = /\.(?:mp4|m4v|mov|avi|mkv|webm|mpeg|mpg|mpe|m2v|m2ts|mts|ts|3gp|3g2|wmv|asf|flv|f4v|ogv|vob|mxf|y4m)$/i;

export default function AssetPage(props) {
  const { imageId, darkMode } = props;
  const { auth, getServerNow, reportResource, retryKey, routeId } = useStartupReadiness();
  const { statuses: upcomingStatuses, registerAsset } = useUpcomingAssetStatus();
  const [image, setImage] = useState(null);
  const [assetClock, setAssetClock] = useState(() => (
    typeof getServerNow === "function" ? getServerNow() : null
  ));
  const [previewDimensions, setPreviewDimensions] = useState(null);
  const [zoomPreviewDimensions, setZoomPreviewDimensions] = useState(null);
  const [sourceDimensions, setSourceDimensions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [zoomImageLoading, setZoomImageLoading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [favLoading, setFavLoading] = useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [pricingSettings, setPricingSettings] = useState(null);
  const [selectedCurrency, setSelectedCurrency] = useState(null);
  const [cartCurrency, setCartCurrency] = useState(null);
  const [subscriptionActive, setSubscriptionActive] = useState(false);
  const [relatedImages, setRelatedImages] = useState([]);
  const [privatePreview, setPrivatePreview] = useState({ url: "", loading: false, error: "" });
  const [videoPreviews, setVideoPreviews] = useState({ frames: [], optimizedVideo: null, originalVideoUrl: "" });
  const [selectedVideoPreview, setSelectedVideoPreview] = useState("video");
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [videoPreviewRefresh, setVideoPreviewRefresh] = useState(0);
  const [deletingVideoPreview, setDeletingVideoPreview] = useState("");
  const [videoPreviewNotice, setVideoPreviewNotice] = useState(null);
  const assetUpcomingStatus = upcomingStatuses[String(image?.id)] || null;
  const checkedServerTime = Date.parse(assetUpcomingStatus?.server_now || "");
  const upcomingStartsAt = assetUpcomingStatus
    ? assetUpcomingStatus.upcoming_starts_at
    : image?.upcomingStartsAt || image?.upcoming_starts_at;
  const upcomingStartTime = image && (assetUpcomingStatus || image.isUpcoming || image.is_upcoming)
    ? Date.parse(upcomingStartsAt || "")
    : NaN;
  const assetIsUpcoming = assetUpcomingStatus
    ? Boolean(assetUpcomingStatus.is_upcoming)
    : Boolean(image?.isUpcoming || image?.is_upcoming);
  const isUpcomingAsset = assetIsUpcoming && !(
    assetUpcomingStatus &&
    Number.isFinite(checkedServerTime) &&
    Number.isFinite(upcomingStartTime) &&
    upcomingStartTime <= checkedServerTime
  );
  const relatedSliderRef = useRef(null);
  const videoPlayerRef = useRef(null);
  const viewedAssetIdsRef = useRef(new Set());

  useEffect(() => {
    setIsVideoPlaying(false);
  }, [imageId, selectedVideoPreview, videoPreviews.optimizedVideo?.url, videoPreviews.originalVideoUrl]);

  useEffect(() => {
    if (!isUpcomingAsset || !image?.id || !upcomingStartsAt) return undefined;
    return registerAsset(image.id, upcomingStartsAt);
  }, [image?.id, isUpcomingAsset, registerAsset, upcomingStartsAt]);

  useEffect(() => {
    if (!isUpcomingAsset || !Number.isFinite(upcomingStartTime)) return undefined;

    const syncAssetClock = () => {
      const currentTime = typeof getServerNow === "function" ? getServerNow() : null;
      if (Number.isFinite(currentTime)) setAssetClock(currentTime);
    };

    syncAssetClock();
    const timer = window.setInterval(syncAssetClock, 1000);
    return () => window.clearInterval(timer);
  }, [checkedServerTime, getServerNow, isUpcomingAsset, upcomingStartTime]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    axios.get(`${API_BASE_URL}/subscription-status`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => setSubscriptionActive(Boolean(response.data?.active && response.data?.canPurchase)))
      .catch(() => setSubscriptionActive(false));
  }, []);

  useEffect(() => {
    let active = true;
    const fetchAndViewImage = async () => {
      if (!imageId) {
        if (active) {
          setError("Invalid asset identifier.");
          setLoading(false);
        }
        reportResource("asset", "ready", "", routeId);
        return;
      }

      try {
        setLoading(true);
        setError("");
        reportResource("asset", "loading", "", routeId);
        const assetKey = String(imageId);
        if (!viewedAssetIdsRef.current.has(assetKey)) {
          viewedAssetIdsRef.current.add(assetKey);
          viewImageRequest(imageId).catch((viewError) => {
            console.error("Failed to record asset view", viewError);
          });
        }
        const res = await getSingleImage(imageId);
        const result = res.data;
        if (!active) return;

        if (!result || typeof result !== "object" || Array.isArray(result)) {
          throw new Error("Asset details response was invalid.");
        }
        if (Object.keys(result).length === 0) {
          setError("Asset not found.");
        } else {
          setImage(result);
        }
        reportResource("asset", "ready", "", routeId);
      } catch (err) {
        if (!active) return;
        console.error(err);
        setError("Unable to load asset details.");
        reportResource("asset", "error", "Unable to load this asset. Please retry.", routeId);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchAndViewImage();
    return () => { active = false; };
  }, [imageId, reportResource, retryKey, routeId]);

  useEffect(() => {
    if (!image?.id) return;
    getRelatedImages(image.id)
      .then((response) => setRelatedImages(Array.isArray(response.data) ? response.data : []))
      .catch(() => setRelatedImages([]));
  }, [image?.id, image?.filename, image?.status]);

  useEffect(() => {
    setVideoPreviewNotice(null);
  }, [image?.id]);

  useEffect(() => {
    const isVideo = VIDEO_FILE_EXTENSION_PATTERN.test(String(image?.filename || ""));
    const isPublicVideo = ["approved", "published", "live"].includes(
      String(image?.status || "").trim().toLowerCase()
    );
    const token = localStorage.getItem("token");
    if (!image?.id || !isVideo || (!isPublicVideo && !token)) {
      setVideoPreviews({ frames: [], optimizedVideo: null, originalVideoUrl: "" });
      setSelectedVideoPreview("video");
      return undefined;
    }

    let active = true;
    const privatePreviewUrls = [];
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const loadPrivatePreview = async (url) => {
      const response = await axios.get(`${API_BASE_URL.replace(/\/+$/, "")}${url}`, {
        headers,
        responseType: "blob",
      });
      const objectUrl = URL.createObjectURL(response.data);
      if (!active) {
        URL.revokeObjectURL(objectUrl);
        return "";
      }
      privatePreviewUrls.push(objectUrl);
      return objectUrl;
    };

    const loadVideoPreviews = async () => {
      try {
        const response = await axios.get(
          `${API_BASE_URL}/api/assets/${encodeURIComponent(String(image.id))}/video-previews`,
          { headers }
        );
        const savedFrames = Array.isArray(response.data?.frames) ? response.data.frames : [];
        const savedOptimizedVideo = response.data?.optimizedVideo || null;
        let frames = savedFrames;
        let optimizedVideo = savedOptimizedVideo;
        let originalVideoUrl = typeof response.data?.originalVideoUrl === "string"
          ? response.data.originalVideoUrl
          : "";

        if (!isPublicVideo) {
          frames = (await Promise.all(savedFrames.map(async (frame) => {
            try {
              const url = await loadPrivatePreview(frame.url);
              return url ? { ...frame, url } : null;
            } catch (previewError) {
              console.error(`Failed to load video frame ${frame.index}`, previewError);
              return null;
            }
          }))).filter(Boolean);
          if (savedOptimizedVideo?.url) {
            try {
              const url = await loadPrivatePreview(savedOptimizedVideo.url);
              optimizedVideo = url ? { ...savedOptimizedVideo, url } : null;
            } catch (previewError) {
              console.error("Failed to load optimized video preview", previewError);
              optimizedVideo = null;
            }
          }
          originalVideoUrl = "";
        }

        if (!active) return;
        setVideoPreviews({ frames, optimizedVideo, originalVideoUrl });
        setSelectedVideoPreview(
          isPublicVideo || optimizedVideo ? "video" : frames[0]?.index ?? "video"
        );
      } catch (previewError) {
        console.error("Failed to load video previews", previewError);
        if (active) {
          setVideoPreviews({ frames: [], optimizedVideo: null, originalVideoUrl: "" });
          setSelectedVideoPreview("video");
        }
      }
    };

    setVideoPreviews({ frames: [], optimizedVideo: null, originalVideoUrl: "" });
    setSelectedVideoPreview("video");
    loadVideoPreviews();

    return () => {
      active = false;
      privatePreviewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [image?.id, image?.filename, image?.status, videoPreviewRefresh]);

  useEffect(() => {
    if (!image?.id) return undefined;
    const status = String(image.status || "").trim().toLowerCase();
    const isPublicAsset = ["approved", "published", "live"].includes(status);
    const usesGeneratedThumbnail = /\.(?:ai|eps|psd|psb)$/i.test(String(image.filename || ""));
    if (!usesGeneratedThumbnail || isPublicAsset) {
      setPrivatePreview({ url: "", loading: false, error: "" });
      return undefined;
    }

    let cancelled = false;
    let objectUrl = "";
    setPrivatePreview({ url: "", loading: true, error: "" });

    const loadPreview = async () => {
      try {
        const token = localStorage.getItem("token");
        if (!isPublicAsset && !token) {
          throw new Error("Admin authentication is required to preview this asset.");
        }
        const url = getAssetPreviewUrl(image, {
          thumbnailOnly: true,
          watermark: true,
          quality: 63,
        });
        const response = await axios.get(url, {
          responseType: "blob",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        objectUrl = URL.createObjectURL(response.data);
        if (!cancelled) {
          setPrivatePreview({ url: objectUrl, loading: false, error: "" });
        }
      } catch (previewError) {
        console.error("Failed to load private asset preview", previewError);
        if (!cancelled) {
          setPrivatePreview({
            url: "",
            loading: false,
            error: "Unable to load asset preview.",
          });
        }
      }
    };

    loadPreview();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image]);

  useEffect(() => {
    if (!image?.id || !/\.(?:ai|eps|psd|psb)$/i.test(String(image.filename || ""))) {
      setSourceDimensions(null);
      return undefined;
    }

    const controller = new AbortController();
    const readDimensions = async () => {
      const response = await fetch(getAssetSourceUrl(image), {
        credentials: "include",
        headers: { Range: "bytes=0-65535" },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Asset source request failed with status ${response.status}`);
      }
      if (response.status !== 206) {
        throw new Error("Asset source server did not honor the bounded range request");
      }

      const dimensions = getAssetSourceDimensions(await response.arrayBuffer(), image.filename);
      if (!dimensions) {
        throw new Error("Asset source does not contain valid dimensions in its header");
      }
      if (!controller.signal.aborted) setSourceDimensions(dimensions);
    };

    readDimensions().catch((dimensionError) => {
      if (!controller.signal.aborted) {
        console.error(`Failed to read artwork dimensions for asset ${image.id}`, dimensionError);
      }
    });
    return () => controller.abort();
  }, [image]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setIsZoomOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const checkFavorited = async () => {
      if (!image) return;
      const token = localStorage.getItem("token");
      if (!token) return;
      try {
        const res = await axios.get(`${API_BASE_URL}/favorites`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const favs = res.data || [];
        const exists = favs.some((f) => Number(f.id) === Number(image.id));
        setIsFavorited(!!exists);
      } catch (err) {
        console.error("Failed to fetch favorites", err);
      }
    };
    checkFavorited();
  }, [image]);

  const isAdmin = auth.status === "authenticated" && auth.role === "admin";

  const deleteGeneratedVideoPreview = async (variant, frameIndex = null) => {
    if (!image?.id || deletingVideoPreview) return;
    const key = variant === "frame" ? `frame-${frameIndex}` : "optimized";
    setDeletingVideoPreview(key);
    setVideoPreviewNotice(null);
    const token = localStorage.getItem("token");
    const previewPath = variant === "frame"
      ? `frame/${frameIndex}`
      : "optimized";

    try {
      const response = await axios.delete(
        `${API_BASE_URL}/api/assets/${encodeURIComponent(String(image.id))}/video-previews/${previewPath}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      setVideoPreviewNotice({
        type: response.data?.cleanupPending ? "warning" : "success",
        message: response.data?.cleanupPending
          ? "Preview removed; storage cleanup is still pending."
          : "Generated preview removed.",
      });
      setVideoPreviewRefresh((refresh) => refresh + 1);
    } catch (deleteError) {
      console.error("Failed to delete generated video preview", deleteError);
      setVideoPreviewNotice({
        type: "error",
        message: deleteError.response?.data?.error || "Unable to remove the generated preview.",
      });
    } finally {
      setDeletingVideoPreview("");
    }
  };

  useEffect(() => {
    // Fetch pricing settings
    const fetchPricingSettings = async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/settings/pricing`);
        setPricingSettings(res.data || {});
      } catch (err) {
        console.error("Failed to fetch pricing settings", err);
      }
    };
    fetchPricingSettings();

    // Fetch cart currency if items exist
    const cartItems = JSON.parse(localStorage.getItem('customer-cart') || '[]');
    if (cartItems.length > 0) {
      const existingCurrency = cartItems[0]?.currency || null;
      setCartCurrency(existingCurrency);
    }
  }, []);

  const addToCart = () => {
    if (!image) return;
    setShowCurrencyModal(true);
    setSelectedCurrency(null);
    // Update cart currency when opening modal
    const cartItems = JSON.parse(localStorage.getItem('customer-cart') || '[]');
    if (cartItems.length > 0) {
      setCartCurrency(cartItems[0]?.currency || null);
    }
  };

  const addToCartWithCurrency = (currency) => {
    if (!image) return;

    const cartKey = "customer-cart";
    let cartItems = [];

    try {
      cartItems = JSON.parse(localStorage.getItem(cartKey) || "[]");
    } catch (err) {
      cartItems = [];
    }

    const exists = cartItems.some((item) => item.id === image.id && item.currency === currency);
    if (!exists) {
      const DEFAULT_CODES = ['INR', 'USD', 'EUR'];
      const defaultCurrencies = DEFAULT_CODES.map((code) => ({
        code,
        amount: Number(pricingSettings?.[`${code.toLowerCase()}_amount`] || 0)
      }));
      const customCurrencies = Array.isArray(pricingSettings?.custom_currency_rows)
        ? pricingSettings.custom_currency_rows.map((row) => ({
            code: row.code,
            amount: Number(row.amount || 0)
          }))
        : [];
      const allCurrencies = [...defaultCurrencies, ...customCurrencies];
      const currencyData = allCurrencies.find((c) => c.code === currency) || { code: currency, amount: 0 };
      const price = Number(currencyData.amount || 0);

      cartItems.push({
        id: image.id,
        title: image.title,
        filename: image.filename,
        collection: image.collection,
        keywords: image.keywords || "",
        category: image.category,
        thumbnail_url: image.thumbnail_url || null,
        thumbnail_status: image.thumbnail_status || null,
        price: price,
        unitPrice: price,
        currency: currency,
        license: image.license || 'Standard license',
        freeAsset: price <= 0,
        contributorId: image.uploaded_by || null,
      });
      saveCartItems(cartItems);
      window.dispatchEvent(new Event("cartUpdated"));
    }

    setShowCurrencyModal(false);
    setSelectedCurrency(null);
  };

  const downloadSubscribedAsset = async () => {
    if (!image) return;
    try {
      const token = localStorage.getItem("token");
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const locationHeaders = await getDownloadLocationHeaders();
      await axios.put(`${API_BASE_URL}/images/${image.id}/download`, {}, { headers });
      const response = await axios.get(`${API_BASE_URL}/images/${image.id}/download-original`, {
        headers: { ...headers, ...locationHeaders },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = image.filename?.split("/").pop() || `${image.title || "asset"}.download`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data || "Unable to download this asset.");
    }
  };

  const likeAsset = async () => {
    if (!image) return;

    try {
      const response = await likeImageRequest(image.id);
      const updatedImage = response.data;
      setImage((prev) => ({
        ...prev,
        likes: updatedImage.likes,
      }));
    } catch (err) {
      console.error("Asset like failed", err);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: 30, color: darkMode ? "#f5f5f5" : "#111" }}>
        Loading asset details...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 30, color: darkMode ? "#f5f5f5" : "#111" }}>
        <p>{error}</p>
      </div>
    );
  }

  if (!image) {
    return null;
  }

  const isPublicAsset = ["approved", "published", "live"].includes(
    String(image.status || "").trim().toLowerCase()
  );
  const isUpcomingLocked = isPublicAsset && (
    assetUpcomingStatus
      ? isUpcomingAsset && (
        !Number.isFinite(checkedServerTime) ||
        !Number.isFinite(upcomingStartTime) ||
        upcomingStartTime > checkedServerTime
      )
      : isUpcomingAsset
  );
  const upcomingRemainingMs = isUpcomingLocked &&
    Number.isFinite(assetClock) &&
    Number.isFinite(upcomingStartTime)
    ? Math.max(0, upcomingStartTime - assetClock)
    : 0;
  const upcomingRemaining = {
    days: Math.floor(upcomingRemainingMs / 86400000),
    hours: Math.floor((upcomingRemainingMs % 86400000) / 3600000),
    minutes: Math.floor((upcomingRemainingMs % 3600000) / 60000),
    seconds: Math.floor((upcomingRemainingMs % 60000) / 1000)
  };
  const isVideoAsset = VIDEO_FILE_EXTENSION_PATTERN.test(String(image.filename || ""));
  const selectedVideoFrame = videoPreviews.frames.find((frame) => frame.index === selectedVideoPreview)
    || videoPreviews.frames[0]
    || null;
  const resolveVideoPreviewUrl = (url) => (
    /^(?:blob:|https?:\/\/)/i.test(url)
      ? url
      : `${API_BASE_URL.replace(/\/+$/, "")}${url}`
  );
  const selectedVideoFrameUrl = selectedVideoFrame
    ? resolveVideoPreviewUrl(selectedVideoFrame.url)
    : "";
  const videoSourceUrl = videoPreviews.optimizedVideo?.url || (
    isPublicAsset
      ? videoPreviews.originalVideoUrl || `${getAssetSourceUrl(image)}?original=true`
      : ""
  );
  const shouldShowVideoWatermark = isPublicAsset && isVideoAsset;
  const shouldRenderVideoPlayer = isVideoAsset && selectedVideoPreview === "video" && Boolean(videoSourceUrl);
  const shouldRenderVideoFrame = isVideoAsset && !shouldRenderVideoPlayer && Boolean(selectedVideoFrame);
  const absoluteVideoSourceUrl = /^(?:blob:|https?:\/\/)/i.test(videoSourceUrl)
    ? videoSourceUrl
    : `${API_BASE_URL.replace(/\/+$/, "")}${videoSourceUrl}`;

  const playVideoFromSurface = () => {
    if (!videoPlayerRef.current?.paused) return;
    videoPlayerRef.current.play().catch((playError) => {
      console.error("Failed to play video preview", playError);
    });
  };

  const hasVideoPreviewOptions = isVideoAsset && (
    videoPreviews.frames.length > 0 || Boolean(videoPreviews.optimizedVideo?.url)
  );
  const supportsCatalogPreview = /\.(?:jpe?g|png|webp|gif|tif|tiff|ai|eps|psd|psb)$/i.test(
    String(image.filename || "")
  );
  const getDetailPreview = (asset) => {
    if (!supportsCatalogPreview) {
      return getAssetPreviewUrl(asset, { quality: 63, watermark: false, useThumbnail: false });
    }
    return isPublicAsset
      ? getAssetPreviewUrl(asset, {
      quality: 63,
      watermark: true,
      renderCatalogPreview: true,
      useThumbnail: false,
    })
      : getAssetPreviewUrl(asset, {
        quality: 63,
        watermark: true,
        previewScale: 0.2,
        useThumbnail: false,
      });
  };
  const usesGeneratedThumbnail = !isPublicAsset &&
    /\.(?:ai|eps|psd|psb)$/i.test(String(image.filename || ""));
  const usesBackendWatermark = supportsCatalogPreview || usesGeneratedThumbnail || shouldRenderVideoFrame;
  const previewUrl = shouldRenderVideoFrame
    ? selectedVideoFrameUrl
    : usesGeneratedThumbnail
      ? privatePreview.url
      : shouldRenderVideoPlayer
        ? selectedVideoFrameUrl || (isPublicAsset ? getAssetThumbnailUrl(image) : "")
        : getDetailPreview(image);
  const fullSizeUrl = shouldRenderVideoFrame
    ? selectedVideoFrameUrl
    : usesGeneratedThumbnail
      ? privatePreview.url
      : getDetailPreview(image);
  const displayDimensions = sourceDimensions || previewDimensions;
  const previewAspectRatio = displayDimensions
    ? displayDimensions.width / displayDimensions.height
    : null;
  const previewWidth = previewAspectRatio
    ? `${MAX_PREVIEW_HEIGHT * previewAspectRatio}px`
    : "100%";
  const zoomAspectRatio = zoomPreviewDimensions
    ? zoomPreviewDimensions.width / zoomPreviewDimensions.height
    : previewAspectRatio;
  const zoomWidth = zoomAspectRatio
    ? Math.min(window.innerWidth * 0.9, window.innerHeight * 0.9 * zoomAspectRatio)
    : Math.min(window.innerWidth * 0.9, window.innerHeight * 0.9 * (16 / 9));
  const zoomHeight = zoomWidth / (zoomAspectRatio || (16 / 9));

  return (
    <div
      className="asset-page-root"
      style={{
        minHeight: "100vh",
        background: darkMode ? "linear-gradient(180deg, #020617 0%, #101828 100%)" : "#f3f4f6",
        color: darkMode ? "#f8fafc" : "#111827",
      }}
    >
      <div
        className="asset-page-layout"
        style={{
          width: "100%",
          display: "grid",
          gap: "32px",
        }}
      >
        <div
          className="asset-page-preview-card"
          style={{
            borderRadius: "32px",
            overflow: "hidden",
            background: darkMode ? "rgba(255,255,255,0.02)" : "#ffffff",
            boxShadow: "none",
            border: "none",
          }}
        >
          <div
            style={{
              position: "relative",
              overflow: "hidden",
              aspectRatio: previewAspectRatio ? `${displayDimensions.width} / ${displayDimensions.height}` : "16 / 9",
              width: previewWidth,
              maxWidth: "100%",
              margin: 0,
              maxHeight: MAX_PREVIEW_HEIGHT,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 20,
              border: darkMode ? "1px solid rgba(255,255,255,0.06)" : "1px solid rgba(226,232,240,1)",
              boxShadow: darkMode ? "0 8px 24px rgba(0,0,0,0.24)" : "0 6px 18px rgba(15,23,42,0.06)",
            }}
          >
            {previewUrl ? (
              shouldRenderVideoPlayer ? (
                <div className="asset-video-player-shell">
                  <video
                    ref={videoPlayerRef}
                    className="asset-video-player"
                    src={absoluteVideoSourceUrl}
                    poster={previewUrl}
                    controls
                    controlsList="nodownload nofullscreen noremoteplayback noplaybackrate"
                    disablePictureInPicture
                    disableRemotePlayback
                    preload="metadata"
                    aria-label={`${image.title || "Asset"} video preview`}
                    onPlay={() => setIsVideoPlaying(true)}
                    onPause={() => setIsVideoPlaying(false)}
                    onEnded={() => setIsVideoPlaying(false)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      display: "block",
                      background: "#000",
                    }}
                  />
                  {shouldShowVideoWatermark && (
                    <AssetWatermark
                      width={displayDimensions?.width || 1280}
                      height={displayDimensions?.height || 720}
                    />
                  )}
                  {!isVideoPlaying && (
                    <button
                      type="button"
                      className="asset-video-play-overlay"
                      aria-label="Play video preview"
                      onClick={playVideoFromSurface}
                    >
                      <span className="asset-video-play-affordance" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                          <path d="M9 6.5v11l9-5.5-9-5.5Z" />
                        </svg>
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <img
                    src={previewUrl}
                    alt={image.title}
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (naturalWidth > 0 && naturalHeight > 0) {
                        setPreviewDimensions({ width: naturalWidth, height: naturalHeight });
                      }
                    }}
                    onClick={() => setIsZoomOpen(true)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      display: "block",
                      cursor: "zoom-in",
                      borderRadius: 18,
                    }}
                  />
                  {(!usesBackendWatermark || (shouldRenderVideoFrame && shouldShowVideoWatermark)) && (
                    <AssetWatermark
                      width={displayDimensions?.width || 640}
                      height={displayDimensions?.height || 360}
                    />
                  )}
                </>
              )
            ) : usesGeneratedThumbnail ? (
              <div role="status" style={{ padding: 20, textAlign: "center" }}>
                {privatePreview.loading ? "Loading asset preview..." : privatePreview.error || "Preview unavailable."}
              </div>
            ) : null}

            {isZoomOpen && (
              <div
                role="dialog"
                aria-modal="true"
                onClick={() => setIsZoomOpen(false)}
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(2,6,23,0.75)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1400,
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: `${zoomWidth}px`,
                    height: `${zoomHeight}px`,
                    borderRadius: 8,
                    overflow: "hidden",
                    position: "relative",
                    flex: "0 0 auto",
                  }}
                >
                  {zoomImageLoading && (
                    <div style={{
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      transform: "translate(-50%, -50%)",
                      color: "#fff",
                      fontSize: "16px",
                    }}>
                      Loading...
                    </div>
                  )}
                  {fullSizeUrl ? (
                    <img
                      src={fullSizeUrl}
                      alt={image.title}
                      onLoad={(event) => {
                        setZoomImageLoading(false);
                        const { naturalWidth, naturalHeight } = event.currentTarget;
                        if (naturalWidth > 0 && naturalHeight > 0) {
                          setZoomPreviewDimensions({ width: naturalWidth, height: naturalHeight });
                        }
                      }}
                      onLoadStart={() => setZoomImageLoading(true)}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "contain",
                        cursor: "zoom-out",
                        display: "block",
                      }}
                    />
                  ) : null}
                  {fullSizeUrl && (!usesBackendWatermark || (shouldRenderVideoFrame && shouldShowVideoWatermark)) && (
                    <AssetWatermark
                      width={zoomPreviewDimensions?.width || displayDimensions?.width || 640}
                      height={zoomPreviewDimensions?.height || displayDimensions?.height || 360}
                    />
                  )}
                </div>
              </div>
            )}
            <div
              style={{
                position: "absolute",
                left: "20px",
                top: "20px",
                padding: "10px 16px",
                borderRadius: "999px",
                background: darkMode ? "rgba(15, 23, 42, 0.8)" : "rgba(255,255,255,0.9)",
                color: darkMode ? "#f8fafc" : "#111827",
                fontSize: "13px",
                fontWeight: 700,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
              }}
            >
              Premium asset
            </div>
          </div>
          {hasVideoPreviewOptions && (
            <div
              role="group"
              aria-label="Video preview options"
              style={{
                display: "flex",
                alignItems: "stretch",
                gap: 10,
                overflowX: "auto",
                marginTop: 16,
                paddingBottom: 4,
              }}
            >
              {videoSourceUrl && (
                <div className="video-preview-card" style={{ position: "relative", flex: "0 0 140px" }}>
                  <button
                    type="button"
                    aria-label={videoPreviews.optimizedVideo ? "Generated video preview" : "Original video preview"}
                    aria-pressed={selectedVideoPreview === "video"}
                    onClick={() => setSelectedVideoPreview("video")}
                    style={{
                      width: "100%",
                      display: "flex",
                      padding: 6,
                      border: `2px solid ${selectedVideoPreview === "video" ? "#2563eb" : darkMode ? "#334155" : "#cbd5e1"}`,
                      borderRadius: 12,
                      background: darkMode ? "#0f172a" : "#fff",
                      cursor: "pointer",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <video
                      src={absoluteVideoSourceUrl}
                      poster={selectedVideoFrameUrl || (isPublicAsset ? getAssetThumbnailUrl(image) : undefined)}
                      muted
                      loop
                      autoPlay
                      playsInline
                      preload="metadata"
                      aria-hidden="true"
                      tabIndex={-1}
                      style={{
                        width: "100%",
                        aspectRatio: "16 / 9",
                        objectFit: "cover",
                        borderRadius: 8,
                        background: "#000",
                      }}
                    />
                  </button>
                  {isAdmin && videoPreviews.optimizedVideo?.url && (
                    <button
                      type="button"
                      className="video-preview-remove-button"
                      aria-label="Remove generated video preview"
                      title="Remove generated video preview"
                      disabled={Boolean(deletingVideoPreview)}
                      onClick={() => deleteGeneratedVideoPreview("optimized")}
                      style={{ cursor: deletingVideoPreview === "optimized" ? "wait" : "pointer" }}
                    >
                      <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false">
                        <path d="m4 4 8 8M12 4l-8 8" />
                      </svg>
                    </button>
                  )}
                </div>
              )}
              {videoPreviews.frames.map((frame) => (
                <div
                  key={frame.index}
                  className="video-preview-card"
                  style={{ position: "relative", flex: "0 0 140px" }}
                >
                  <button
                    type="button"
                    aria-label={`Preview thumbnail at ${Number(frame.timestamp).toFixed(1)} seconds`}
                    aria-pressed={selectedVideoPreview === frame.index}
                    onClick={() => setSelectedVideoPreview(frame.index)}
                    style={{
                      width: "100%",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      padding: 6,
                      border: `2px solid ${selectedVideoPreview === frame.index ? "#2563eb" : darkMode ? "#334155" : "#cbd5e1"}`,
                      borderRadius: 12,
                      color: darkMode ? "#e2e8f0" : "#1e293b",
                      background: darkMode ? "#0f172a" : "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <img
                      src={resolveVideoPreviewUrl(frame.url)}
                      alt={`Video frame at ${Number(frame.timestamp).toFixed(1)} seconds`}
                      loading="lazy"
                      decoding="async"
                      style={{
                        width: "100%",
                        aspectRatio: "16 / 9",
                        objectFit: "cover",
                        borderRadius: 12,
                      }}
                    />
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className="video-preview-remove-button"
                      aria-label={`Remove thumbnail at ${Number(frame.timestamp).toFixed(1)} seconds`}
                      title="Remove generated thumbnail"
                      disabled={Boolean(deletingVideoPreview)}
                      onClick={() => deleteGeneratedVideoPreview("frame", frame.index)}
                      style={{
                        cursor: deletingVideoPreview === `frame-${frame.index}` ? "wait" : "pointer",
                      }}
                    >
                      <svg aria-hidden="true" viewBox="0 0 16 16" focusable="false">
                        <path d="m4 4 8 8M12 4l-8 8" />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {videoPreviewNotice && (
            <div
              role={videoPreviewNotice.type === "error" ? "alert" : "status"}
              style={{
                marginTop: 10,
                color: videoPreviewNotice.type === "error"
                  ? "#b91c1c"
                  : videoPreviewNotice.type === "warning"
                    ? "#92400e"
                    : darkMode ? "#86efac" : "#166534",
                fontSize: "0.9rem",
              }}
            >
              {videoPreviewNotice.message}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "24px",
          }}
        >
          <div
            className="asset-page-info-card"
            style={{
              background: darkMode ? "rgba(255,255,255,0.04)" : "#ffffff",
              borderRadius: "28px",
              boxShadow: darkMode ? "0 24px 60px rgba(0,0,0,0.24)" : "0 20px 50px rgba(15,23,42,0.08)",
              border: darkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(226,232,240,1)",
            }}
          >
            <div style={{ marginBottom: "22px" }}>
              <p
                style={{
                  margin: 0,
                  marginBottom: "12px",
                  color: darkMode ? "#93c5fd" : "#2563eb",
                  fontSize: "13px",
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                  fontWeight: 700,
                }}
              >
                Exclusive collection
              </p>
              <h1 className="asset-page-title" style={{ margin: 0 }}>
                {image.title || "Untitled asset"}
              </h1>
            </div>

            <p
              style={{
                margin: 0,
                marginBottom: "24px",
                color: darkMode ? "#d1d5db" : "#475569",
                lineHeight: 1.75,
                fontSize: "1rem",
              }}
            >
              {image.description || "No description provided."}
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "28px" }}>
              {image.collection ? (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "10px 16px",
                    borderRadius: "999px",
                    background: darkMode ? "rgba(59,130,246,0.15)" : "rgba(59,130,246,0.12)",
                    color: darkMode ? "#bfdbfe" : "#1d4ed8",
                    fontWeight: 600,
                    fontSize: "0.95rem",
                  }}
                >
                  Collection: {image.collection}
                </span>
              ) : null}
              {image.category ? (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "10px 16px",
                    borderRadius: "999px",
                    background: darkMode ? "rgba(229,231,235,0.08)" : "rgba(15,23,42,0.04)",
                    color: darkMode ? "#e2e8f0" : "#0f172a",
                    fontWeight: 600,
                    fontSize: "0.95rem",
                  }}
                >
                  Category: {image.category}
                </span>
              ) : null}
            </div>

            <div
              className="asset-page-stats"
              style={{
                display: "grid",
                marginBottom: "28px",
              }}
            >
              <div
                className="asset-page-stat"
                style={{
                  borderRadius: "20px",
                  background: darkMode ? "rgba(255,255,255,0.04)" : "#f8fafc",
                  border: darkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(226,232,240,1)",
                }}
              >
                <div className="asset-page-stat-label" style={{ color: darkMode ? "#cbd5e1" : "#6b7280", marginBottom: "6px" }}>
                  Likes
                </div>
                <div className="asset-page-stat-value" style={{ fontWeight: 700 }}>{image.likes || 0}</div>
              </div>
              <div
                className="asset-page-stat"
                style={{
                  borderRadius: "20px",
                  background: darkMode ? "rgba(255,255,255,0.04)" : "#f8fafc",
                  border: darkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(226,232,240,1)",
                }}
              >
                <div className="asset-page-stat-label" style={{ color: darkMode ? "#cbd5e1" : "#6b7280", marginBottom: "6px" }}>
                  Views
                </div>
                <div className="asset-page-stat-value" style={{ fontWeight: 700 }}>{image.views || 0}</div>
              </div>
              <div
                className="asset-page-stat"
                style={{
                  borderRadius: "20px",
                  background: darkMode ? "rgba(255,255,255,0.04)" : "#f8fafc",
                  border: darkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(226,232,240,1)",
                }}
              >
                <div className="asset-page-stat-label" style={{ color: darkMode ? "#cbd5e1" : "#6b7280", marginBottom: "6px" }}>
                  Downloads
                </div>
                <div className="asset-page-stat-value" style={{ fontWeight: 700 }}>{image.downloads || 0}</div>
              </div>
            </div>

            <div style={{ display: "grid", gap: "14px" }}>
              {isUpcomingLocked ? (
                <div
                  role="status"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "18px 20px",
                    borderRadius: "16px",
                    border: `1px solid ${darkMode ? "rgba(251, 191, 36, 0.35)" : "#fde68a"}`,
                    background: darkMode
                      ? "linear-gradient(135deg, rgba(120,53,15,0.35), rgba(251,191,36,0.10))"
                      : "linear-gradient(135deg, #fffbeb, #fff7ed)",
                    color: darkMode ? "#fef3c7" : "#92400e",
                    textAlign: "center",
                    boxShadow: "0 18px 40px rgba(245, 158, 11, 0.12)"
                  }}
                >
                  <div style={{ fontSize: "0.78rem", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                    Sale opens in
                  </div>
                  <div style={{ marginTop: "8px", fontSize: "1.45rem", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                    {String(upcomingRemaining.days).padStart(2, "0")}d : {String(upcomingRemaining.hours).padStart(2, "0")}h : {String(upcomingRemaining.minutes).padStart(2, "0")}m : {String(upcomingRemaining.seconds).padStart(2, "0")}s
                  </div>
                  <div style={{ marginTop: "6px", fontSize: "0.78rem", opacity: 0.82 }}>
                    Add to cart will be available when the sale starts
                  </div>
                </div>
              ) : subscriptionActive ? <button
                type="button"
                onClick={downloadSubscribedAsset}
                style={{ width: "100%", padding: "16px 20px", borderRadius: "16px", border: "none", background: "#16a34a", color: "#ffffff", fontWeight: 700, cursor: "pointer", boxShadow: "0 18px 40px rgba(22, 163, 74, 0.24)" }}
              >
                Download with subscription
              </button> : <button
                type="button"
                onClick={addToCart}
                style={{
                  width: "100%",
                  padding: "16px 20px",
                  borderRadius: "16px",
                  border: "none",
                  background: "#2563eb",
                  color: "#ffffff",
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 18px 40px rgba(37, 99, 235, 0.24)",
                }}
              >
                Add to cart
              </button>}
              <div className="asset-page-secondary-actions" style={{ display: "grid", gap: "14px" }}>
                <button
                  type="button"
                  onClick={async () => {
                    if (isFavorited || favLoading) return;
                    setFavLoading(true);
                    try {
                      const token = localStorage.getItem("token");
                      await addFavoriteRequest(image.id, token);
                      setIsFavorited(true);
                      window.dispatchEvent(new Event("favoritesUpdated"));
                    } catch (err) {
                      console.error("Favorite Error:", err);
                    } finally {
                      setFavLoading(false);
                    }
                  }}
                  disabled={isFavorited}
                  style={{
                    width: "100%",
                    padding: "14px 18px",
                    borderRadius: "16px",
                    border: "1px solid transparent",
                    background: darkMode ? "rgba(255,255,255,0.08)" : "#f8fafc",
                    color: darkMode ? "#ffffff" : "#111827",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {isFavorited ? "Saved" : favLoading ? "Saving..." : "Add to favorites"}
                </button>
                <button
                  type="button"
                  onClick={likeAsset}
                  style={{
                    width: "100%",
                    padding: "14px 18px",
                    borderRadius: "16px",
                    border: "1px solid transparent",
                    background: darkMode ? "rgba(255,255,255,0.08)" : "#f8fafc",
                    color: darkMode ? "#ffffff" : "#111827",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Like
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "14px" }}>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href);
                      await shareImageRequest(image?.id);
                    } catch (err) {
                      console.error("Copy failed", err);
                    } finally {
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2000);
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "14px 18px",
                    borderRadius: "16px",
                    border: "1px solid transparent",
                    background: darkMode ? "rgba(255,255,255,0.08)" : "#f8fafc",
                    color: darkMode ? "#ffffff" : "#111827",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {shareCopied ? "Copied!" : "Share"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {relatedImages.length > 0 && (
          <section
            className="asset-page-related"
            aria-labelledby="related-assets-heading"
            style={{
              gridColumn: "1 / -1",
              marginTop: "8px",
              padding: "28px 0 4px",
              borderTop: darkMode ? "1px solid rgba(255,255,255,0.1)" : "1px solid #e2e8f0",
            }}
          >
            <div className="asset-page-related-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px", marginBottom: "16px" }}>
              <h2 id="related-assets-heading" style={{ margin: 0, fontSize: "1.45rem" }}>Related assets</h2>
              <div style={{ display: "flex", gap: "8px" }}>
                {[-1, 1].map((direction) => (
                  <button
                    key={direction}
                    type="button"
                    aria-label={direction < 0 ? "Previous related assets" : "Next related assets"}
                    onClick={() => relatedSliderRef.current?.scrollBy({ left: direction * 320, behavior: "smooth" })}
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "50%",
                      border: darkMode ? "1px solid rgba(255,255,255,0.15)" : "1px solid #cbd5e1",
                      background: darkMode ? "rgba(255,255,255,0.06)" : "#ffffff",
                      color: darkMode ? "#f8fafc" : "#111827",
                      cursor: "pointer",
                      fontSize: "20px",
                    }}
                  >
                    {direction < 0 ? "‹" : "›"}
                  </button>
                ))}
              </div>
            </div>
            <div
              ref={relatedSliderRef}
              style={{ display: "flex", gap: "16px", overflowX: "auto", scrollBehavior: "smooth", paddingBottom: "12px" }}
            >
              {relatedImages.map((related) => {
                const slug = String(related.title || "asset").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
                return (
                  <a
                    key={related.id}
                    href={`/asset/${slug || "asset"}-${related.id}`}
                    style={{ flex: "0 0 220px", textDecoration: "none", color: "inherit" }}
                  >
                    <img
                      src={getAssetPreviewUrl(related, { thumbnailOnly: true })}
                      alt={related.title || "Related asset"}
                      loading="lazy"
                      decoding="async"
                      style={{ width: "100%", aspectRatio: "16 / 10", objectFit: "contain", background: "#e8eaed", display: "block", borderRadius: "14px" }}
                    />
                    <div style={{ marginTop: "10px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {related.title || "Untitled asset"}
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {/* Currency Selection Modal */}
        {showCurrencyModal && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0, 0, 0, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1000,
            }}
            onClick={() => {
              setShowCurrencyModal(false);
              setSelectedCurrency(null);
            }}
          >
            <div
              style={{
                background: darkMode ? "#1f2937" : "#ffffff",
                borderRadius: "16px",
                padding: "32px",
                maxWidth: "400px",
                width: "90%",
                boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h2
                style={{
                  margin: "0 0 24px 0",
                  fontSize: "24px",
                  fontWeight: 700,
                  color: darkMode ? "#f8fafc" : "#111827",
                }}
              >
                Select Currency
              </h2>
              <p
                style={{
                  margin: "0 0 24px 0",
                  color: darkMode ? "#cbd5e1" : "#475569",
                  fontSize: "14px",
                }}
              >
                {cartCurrency ? `You are currently shopping in ${cartCurrency}. Select the same currency to add more items.` : "Choose your preferred currency to add to cart:"}
              </p>

              <div style={{ display: "grid", gap: "12px" }}>
                {(() => {
                  const DEFAULT_CODES = ['INR', 'USD', 'EUR'];
                  const defaultCurrencies = DEFAULT_CODES.map((code) => ({
                    code,
                    amount: pricingSettings?.[`${code.toLowerCase()}_amount`] || 0
                  }));
                  const customCurrencies = Array.isArray(pricingSettings?.custom_currency_rows)
                    ? pricingSettings.custom_currency_rows
                    : [];
                  return [...defaultCurrencies, ...customCurrencies].map((curr) => {
                    const isDisabled = cartCurrency && cartCurrency !== curr.code;
                    const displayAmount = Number(curr.amount || 0);
                    return (
                      <button
                        key={curr.code || curr.id}
                        onClick={() => !isDisabled && addToCartWithCurrency(curr.code)}
                        disabled={isDisabled}
                        style={{
                          width: "100%",
                          padding: "16px",
                          borderRadius: "12px",
                          border: selectedCurrency === curr.code ? "2px solid #2563eb" : isDisabled ? "1px solid #cbd5e1" : "1px solid #e2e8f0",
                          background: isDisabled ? (darkMode ? "rgba(255,255,255,0.05)" : "#f0f0f0") : (selectedCurrency === curr.code ? "#f0f9ff" : (darkMode ? "#374151" : "#f8fafc")),
                          color: isDisabled ? (darkMode ? "#9ca3af" : "#9ca3af") : (darkMode ? "#f8fafc" : "#111827"),
                          cursor: isDisabled ? "not-allowed" : "pointer",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontWeight: 600,
                          transition: "all 0.2s ease",
                          opacity: isDisabled ? 0.6 : 1,
                        }}
                        onMouseEnter={(e) => {
                          if (!isDisabled) {
                            e.target.style.borderColor = "#2563eb";
                            e.target.style.background = darkMode ? "#464f5f" : "#f0f9ff";
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isDisabled && selectedCurrency !== curr.code) {
                            e.target.style.borderColor = "#e2e8f0";
                            e.target.style.background = darkMode ? "#374151" : "#f8fafc";
                          }
                        }}
                      >
                        <span>{curr.code} {isDisabled && "(locked)"}</span>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: "16px", fontWeight: 700, color: isDisabled ? "#9ca3af" : "#2563eb" }}>
                            {displayAmount}
                          </div>
                        </div>
                      </button>
                    );
                  });
                })()}
              </div>

              <button
                onClick={() => {
                  setShowCurrencyModal(false);
                  setSelectedCurrency(null);
                }}
                style={{
                  width: "100%",
                  marginTop: "16px",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: darkMode ? "#464f5f" : "#e2e8f0",
                  color: darkMode ? "#f8fafc" : "#111827",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
