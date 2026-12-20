import { API_BASE_URL } from "../../../utils/apiBaseUrl.js";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getAssetPreviewUrl } from "../../../utils/assetPreview";
import UpcomingAssetRibbons from "../../UpcomingAssetRibbons";
import useAutoScrollingCarousel from "../useAutoScrollingCarousel";
import "./TrendingAssets.css";

function TrendingImages({
  trendingImages,
  darkMode,
}) {
  const [liveTrendingImages, setLiveTrendingImages] = useState([]);
  const [hasLoadedLiveTrending, setHasLoadedLiveTrending] = useState(false);
  const navigate = useNavigate();

  const slugify = (text) =>
    String(text || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

  const getAssetUrl = (image) => {
    const slug = slugify(image.title || "asset");
    return `/asset/${slug}-${image.id}`;
  };

  useEffect(() => {
    let active = true;
    const loadTrendingImages = async () => {
      try {
        const response = await axios.get(
          `${API_BASE_URL}/images/trending`
        );
        const assets = Array.isArray(response.data) ? response.data : [];
        if (active) {
          setLiveTrendingImages(assets);
          setHasLoadedLiveTrending(true);
        }
      } catch (error) {
        console.error("Failed to load trending images", error);
      }
    };

    loadTrendingImages();

    const handleRefresh = () => {
      window.setTimeout(loadTrendingImages, 250);
    };

    window.addEventListener("asset-updated", handleRefresh);
    window.addEventListener("asset-refresh", handleRefresh);
    window.addEventListener("home-assets-refresh", handleRefresh);

    return () => {
      active = false;
      window.removeEventListener("asset-updated", handleRefresh);
      window.removeEventListener("asset-refresh", handleRefresh);
      window.removeEventListener("home-assets-refresh", handleRefresh);
    };
  }, []);

  const imagesToShow = [...(hasLoadedLiveTrending ? liveTrendingImages : trendingImages || [])]
    .sort((first, second) => (
      Number(second.isAutoTrending ? second.autoTrendingDownloads || 0 : second.downloads || 0) -
        Number(first.isAutoTrending ? first.autoTrendingDownloads || 0 : first.downloads || 0) ||
      String(second.id || "").localeCompare(String(first.id || ""), undefined, { numeric: true })
    ));
  const {
    canScrollLeft,
    canScrollRight,
    carouselItems,
    scroll: scrollTrendingImages,
    trackRef: trendingTrackRef,
    viewportRef: trendingViewportRef,
  } = useAutoScrollingCarousel(imagesToShow, 15000);

  return (
    <section className={`trending-carousel${darkMode ? " trending-carousel--dark" : ""}`}>
      <div className="trending-carousel-header">
        <h2 className="trending-section-heading">
          <span className="trending-flame" aria-hidden="true">
            <svg className="trending-flame__fallback" viewBox="0 0 36 40">
              <defs>
                <radialGradient id="trending-flame-outer-gradient" cx="48%" cy="74%" r="76%">
                  <stop offset="0%" stopColor="#ffe65c" />
                  <stop offset="42%" stopColor="#ff9d00" />
                  <stop offset="76%" stopColor="#f04400" />
                  <stop offset="100%" stopColor="#a81d00" />
                </radialGradient>
                <linearGradient id="trending-flame-inner-gradient" x1="50%" y1="100%" x2="50%" y2="0%">
                  <stop offset="0%" stopColor="#fffde0" />
                  <stop offset="58%" stopColor="#ffe34d" />
                  <stop offset="100%" stopColor="#ff9f00" />
                </linearGradient>
              </defs>
              <path
                className="trending-flame__outer"
                d="M18.5 1.5c2.4 6.4 7.7 9 10.1 15.3 2.4 6.3.2 13.8-4.6 17.5-4.3 3.4-11.6 3.5-16.2.1-4.4-3.3-5.6-9.5-3.6-14.8 1.6-4.1 4.8-6.7 6.1-10.9 1.4 2 1.9 3.5 1.8 5.4 3.4-3.4 4.9-7.8 6.4-12.6Z"
              />
              <path
                className="trending-flame__lick"
                d="M21.1 5.8c1.1 4.3 5.1 6.5 6.1 11.2.6 2.8.1 5.2-1.4 7.4-.1-3.4-1.8-5.3-3.7-7.2-2.5-2.5-3.2-6.2-1-11.4Z"
              />
              <path
                className="trending-flame__lick trending-flame__lick--small"
                d="M9.1 26.1c.1-2.1 1-4 2.7-5.8.1 2.2 1 3.5 2 4.6-.4 3.1-1.7 5.2-3.6 6.2-.9-1.4-1.2-3.1-1.1-5Z"
              />
              <path
                className="trending-flame__inner"
                d="M18.3 17.8c1.2 3.2 4.9 5.5 4.8 9.4-.1 4.1-2.1 6.7-5.2 6.7-3.4 0-5.4-2.5-5.1-5.6.2-2.4 2.1-4.6 3.5-6.8.8 1.7 1.3 2.5 1.9 3 .6-2 .6-4 .1-6.7Z"
              />
              <path
                className="trending-flame__highlight"
                d="M17.4 23.2c.7 1.6 1.8 2.9 1.7 4.4-.1 1-.5 1.8-1.3 2.3.2-1.1-.1-2-.8-3-.6-1.1-.5-2.3.4-3.7Z"
              />
              <path
                className="trending-flame__core"
                d="M18 27.1c.8 1.5 2 2.4 2 3.9 0 1.2-.8 2-2.1 2-1.2 0-2-.8-2-1.9 0-1.3 1.1-2.3 2.1-4Z"
              />
            </svg>
          </span>{" "}
          Trending Assets
        </h2>
        <div className="trending-carousel-controls" role="group" aria-label="Trending asset navigation">
          <button
            type="button"
            className="trending-carousel-arrow"
            aria-label="Scroll trending assets left"
            aria-controls="trending-images-viewport"
            disabled={!canScrollLeft}
            onClick={() => scrollTrendingImages(-1)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
              <path d="m12.5 4.5-5.5 5.5 5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="trending-carousel-arrow"
            aria-label="Scroll trending assets right"
            aria-controls="trending-images-viewport"
            disabled={!canScrollRight}
            onClick={() => scrollTrendingImages(1)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
              <path d="m7.5 4.5 5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div
        id="trending-images-viewport"
        ref={trendingViewportRef}
        className="trending-carousel-viewport"
        role="region"
        aria-label="Trending assets"
      >
        {imagesToShow.length > 0 ? (
          <div className="trending-carousel-track" ref={trendingTrackRef}>
            {carouselItems.map(({ image, isLoopClone }) => (
              <div
                key={`trending-${image.id}-${image.filename}${isLoopClone ? "-loop" : ""}`}
                className="trending-carousel-card"
                role="link"
                tabIndex={isLoopClone ? -1 : 0}
                aria-hidden={isLoopClone ? "true" : undefined}
                onClick={() => navigate(getAssetUrl(image))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    navigate(getAssetUrl(image));
                  }
                }}
              >
                <UpcomingAssetRibbons image={image} />
                <img
                  src={getAssetPreviewUrl(image, { quality: 50, watermark: false, thumbnailOnly: true })}
                  alt={image.title || "Trending asset"}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="trending-carousel-empty">No trending assets yet.</p>
        )}
      </div>
    </section>
  );
}

export default TrendingImages;
