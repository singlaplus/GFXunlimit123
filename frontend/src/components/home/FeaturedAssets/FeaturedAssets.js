import { API_BASE_URL } from "../../../utils/apiBaseUrl.js";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getAssetPreviewUrl } from "../../../utils/assetPreview";
import UpcomingAssetRibbons from "../../UpcomingAssetRibbons";
import useAutoScrollingCarousel from "../useAutoScrollingCarousel";
import "./FeaturedAssets.css";

function FeaturedImages({
  featuredImages,
  darkMode,
  onFeaturedImageIdsLoaded,
}) {
  const [liveFeaturedImages, setLiveFeaturedImages] = useState([]);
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

  const imagesToShow = [...(liveFeaturedImages.length > 0 ? liveFeaturedImages : featuredImages || [])]
    .sort((first, second) => {
      const firstUploadedAt = Date.parse(first.created_at || first.createdAt || first.uploadedAt || "") || 0;
      const secondUploadedAt = Date.parse(second.created_at || second.createdAt || second.uploadedAt || "") || 0;
      return secondUploadedAt - firstUploadedAt ||
        String(second.id || "").localeCompare(String(first.id || ""), undefined, { numeric: true });
    });
  const {
    canScrollLeft,
    canScrollRight,
    carouselItems,
    scroll: scrollFeaturedImages,
    trackRef: featuredTrackRef,
    viewportRef: featuredViewportRef,
  } = useAutoScrollingCarousel(imagesToShow, 9000);

  useEffect(() => {
    const loadFeaturedImages = async () => {
      try {
        const res = await axios.get(
          `${API_BASE_URL}/images?featured=true&limit=1000`
        );
        const assets = Array.isArray(res.data?.images) ? res.data.images : [];
        setLiveFeaturedImages(assets);
        onFeaturedImageIdsLoaded?.(
          assets.map((image) => String(image.id))
        );
      } catch (err) {
        console.error("Failed to load featured images", err);
      }
    };

    loadFeaturedImages();

    const handleRefresh = () => {
      window.setTimeout(() => {
        loadFeaturedImages();
      }, 250);
    };

    window.addEventListener("asset-updated", handleRefresh);
    window.addEventListener("asset-refresh", handleRefresh);
    window.addEventListener("home-assets-refresh", handleRefresh);

    return () => {
      window.removeEventListener("asset-updated", handleRefresh);
      window.removeEventListener("asset-refresh", handleRefresh);
      window.removeEventListener("home-assets-refresh", handleRefresh);
    };
  }, [onFeaturedImageIdsLoaded]);

  useEffect(() => {
    if (liveFeaturedImages.length === 0 && Array.isArray(featuredImages)) {
      onFeaturedImageIdsLoaded?.(
        featuredImages.map((image) => String(image.id))
      );
    }
  }, [featuredImages, liveFeaturedImages.length, onFeaturedImageIdsLoaded]);

  return (
    <section className={`featured-carousel${darkMode ? " featured-carousel--dark" : ""}`}>
      <div className="featured-carousel-header">
        <h2 className="featured-section-heading">
          <span className="featured-starburst" aria-hidden="true">
            <svg viewBox="0 0 32 32">
              <g className="featured-starburst__burst">
                <path d="M16 2v5m0 18v5M2 16h5m18 0h5M5.8 5.8l3.6 3.6m13.2 13.2 3.6 3.6m0-20.4-3.6 3.6M9.4 22.6l-3.6 3.6" />
                <circle className="featured-starburst__particle" cx="16" cy="2" r="1" />
                <circle className="featured-starburst__particle" cx="30" cy="16" r="1" />
                <circle className="featured-starburst__particle" cx="16" cy="30" r="1" />
                <circle className="featured-starburst__particle" cx="2" cy="16" r="1" />
              </g>
              <g className="featured-starburst__burst featured-starburst__burst--secondary">
                <path d="m8 3 .8 2.2L11 6l-2.2.8L8 9l-.8-2.2L5 6l2.2-.8zm16 18 .8 2.2L27 24l-2.2.8L24 27l-.8-2.2L21 24l2.2-.8z" />
                <circle className="featured-starburst__particle" cx="5" cy="23" r=".8" />
                <circle className="featured-starburst__particle" cx="27" cy="9" r=".8" />
              </g>
              <path
                className="featured-starburst__core"
                d="m16 9 2.2 4.8 4.8 2.2-4.8 2.2-2.2 4.8-2.2-4.8L9 16l4.8-2.2z"
              />
            </svg>
          </span>{" "}
          Featured Assets
        </h2>
        <div className="featured-carousel-controls" role="group" aria-label="Featured asset navigation">
          <button
            type="button"
            className="featured-carousel-arrow"
            aria-label="Scroll featured assets left"
            aria-controls="featured-images-viewport"
            disabled={!canScrollLeft}
            onClick={() => scrollFeaturedImages(-1)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
              <path d="m12.5 4.5-5.5 5.5 5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="featured-carousel-arrow"
            aria-label="Scroll featured assets right"
            aria-controls="featured-images-viewport"
            disabled={!canScrollRight}
            onClick={() => scrollFeaturedImages(1)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none">
              <path d="m7.5 4.5 5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div
        id="featured-images-viewport"
        ref={featuredViewportRef}
        className="featured-carousel-viewport"
        role="region"
        aria-label="Featured assets"
      >
        {imagesToShow.length > 0 ? (
          <div className="featured-carousel-track" ref={featuredTrackRef}>
            {carouselItems.map(({ image, isLoopClone }) => (
              <div
                key={`featured-${image.id}-${image.filename}${isLoopClone ? "-loop" : ""}`}
                className="featured-carousel-card"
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
                  alt={image.title || "Featured asset"}
                  loading="lazy"
                  decoding="async"
                />
              </div>
            ))}
          </div>
        ) : (
          <p className="featured-carousel-empty">No featured images yet.</p>
        )}
      </div>
    </section>
  );
}

export default FeaturedImages;