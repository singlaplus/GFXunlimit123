import { useEffect, useRef, useState } from "react";

const VISIBLE_ITEM_COUNT = 5;
const DEFAULT_AUTO_SCROLL_INTERVAL_MS = 15000;

export default function useAutoScrollingCarousel(
  images,
  autoScrollIntervalMs = DEFAULT_AUTO_SCROLL_INTERVAL_MS
) {
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const imageIds = images.map((image) => String(image.id)).join(",");
  const shouldLoop = images.length > VISIBLE_ITEM_COUNT;
  const carouselItems = shouldLoop
    ? [
      ...images.map((image) => ({ image, isLoopClone: false })),
      ...images.slice(0, VISIBLE_ITEM_COUNT).map((image) => ({ image, isLoopClone: true }))
    ]
    : images.map((image) => ({ image, isLoopClone: false }));

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;

    viewport.scrollLeft = 0;
    let scrollEndFallback = null;
    const updateScrollControls = () => {
      const maxScrollLeft = viewport.scrollWidth - viewport.clientWidth;
      setCanScrollLeft(viewport.scrollLeft > 12);
      setCanScrollRight(maxScrollLeft - viewport.scrollLeft > 12);
    };
    const resetLoopScroll = () => {
      if (!shouldLoop) return;
      const firstCard = trackRef.current?.firstElementChild;
      const firstLoopClone = trackRef.current?.children[images.length];
      if (!firstCard || !firstLoopClone) return;

      const loopOffset = firstLoopClone.getBoundingClientRect().left -
        firstCard.getBoundingClientRect().left;
      if (viewport.scrollLeft + 12 < loopOffset) return;

      const previousScrollBehavior = viewport.style.scrollBehavior;
      viewport.style.scrollBehavior = "auto";
      viewport.scrollLeft = Math.max(0, viewport.scrollLeft - loopOffset);
      viewport.style.scrollBehavior = previousScrollBehavior;
      updateScrollControls();
    };
    const handleScroll = () => {
      updateScrollControls();
      if (!shouldLoop || "onscrollend" in viewport) return;
      window.clearTimeout(scrollEndFallback);
      scrollEndFallback = window.setTimeout(resetLoopScroll, 500);
    };
    const handleScrollEnd = () => {
      window.clearTimeout(scrollEndFallback);
      resetLoopScroll();
    };

    viewport.addEventListener("scroll", handleScroll, { passive: true });
    viewport.addEventListener("scrollend", handleScrollEnd);
    window.addEventListener("resize", updateScrollControls);
    updateScrollControls();

    return () => {
      window.clearTimeout(scrollEndFallback);
      viewport.removeEventListener("scroll", handleScroll);
      viewport.removeEventListener("scrollend", handleScrollEnd);
      window.removeEventListener("resize", updateScrollControls);
    };
  }, [imageIds, images.length, shouldLoop]);

  useEffect(() => {
    if (!shouldLoop) return undefined;

    const autoScrollInterval = window.setInterval(() => {
      const viewport = viewportRef.current;
      const firstCard = trackRef.current?.firstElementChild;
      const track = trackRef.current;
      if (!viewport || !firstCard || !track) return;

      const gap = Number.parseFloat(window.getComputedStyle(track).columnGap) || 0;
      const cardStep = firstCard.getBoundingClientRect().width + gap;
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      viewport.scrollBy({
        left: cardStep,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }, autoScrollIntervalMs);

    return () => window.clearInterval(autoScrollInterval);
  }, [autoScrollIntervalMs, imageIds, shouldLoop]);

  const scroll = (direction) => {
    const viewport = viewportRef.current;
    const firstCard = trackRef.current?.firstElementChild;
    const track = trackRef.current;
    if (!viewport || !firstCard || !track) return;

    const gap = Number.parseFloat(window.getComputedStyle(track).columnGap) || 0;
    const cardStep = firstCard.getBoundingClientRect().width + gap;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollBy({
      left: direction * cardStep,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  return {
    canScrollLeft,
    canScrollRight,
    carouselItems,
    scroll,
    trackRef,
    viewportRef,
  };
}
