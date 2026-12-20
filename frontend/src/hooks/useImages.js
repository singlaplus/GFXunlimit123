import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { getImages } from "../services/imageService";
import { getIndiaDateKey } from "../utils/indiaTime";

const noop = () => {};

const mergeImagesById = (currentImages, nextImages) => {
  const knownIds = new Set(currentImages.map((image) => String(image.id)));
  return [
    ...currentImages,
    ...nextImages.filter((image) => {
      const id = String(image.id);
      if (knownIds.has(id)) return false;
      knownIds.add(id);
      return true;
    }),
  ];
};

export const sortAssetsByUploadDate = (assets) => [...assets].sort((a, b) => {
  const today = getIndiaDateKey(new Date());
  const now = Date.now();
  const isActiveUpcoming = (asset) => {
    const reviewedTime = Date.parse(asset.reviewed_at || "");
    const liveTime = Date.parse(asset.upcoming_starts_at || asset.upcomingStartsAt || "");
    return Boolean(asset.is_upcoming ?? asset.isUpcoming) &&
      Number.isFinite(reviewedTime) &&
      reviewedTime <= now &&
      Number.isFinite(liveTime) &&
      liveTime > now;
  };
  const aUpcoming = isActiveUpcoming(a);
  const bUpcoming = isActiveUpcoming(b);
  if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;

  const aToday = Boolean(a.reviewed_at) && getIndiaDateKey(a.reviewed_at) === today;
  const bToday = Boolean(b.reviewed_at) && getIndiaDateKey(b.reviewed_at) === today;
  if (aToday !== bToday) return aToday ? -1 : 1;

  const aDate = Date.parse(a.reviewed_at || a.created_at);
  const bDate = Date.parse(b.reviewed_at || b.created_at);
  const aHasDate = Number.isFinite(aDate);
  const bHasDate = Number.isFinite(bDate);

  if (aHasDate && bHasDate && aDate !== bDate) return bDate - aDate;
  if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
  return Number(b.id) - Number(a.id);
});

export default function useImages({
  currentPage,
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
  search = "",
  sortType = "newest",
  isExplorePage = false,
  reportResource = noop,
  readinessRouteId = "",
  readinessEnabled = false,
  retryKey = 0,
}) {
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [loadedPage, setLoadedPage] = useState(0);
  const loadedPageQueryKeyRef = useRef(null);
  const requestSequenceRef = useRef(0);
  const requestControllerRef = useRef(null);
  const exploreCatalogCacheRef = useRef(null);
  const loadingMoreRef = useRef(false);
  const skipPageFetchRef = useRef(null);
  const previousExplorePageRef = useRef(false);
  const readinessAttemptRef = useRef({
    routeId: readinessRouteId,
    retryKey,
    settled: false,
  });
  if (
    readinessAttemptRef.current.routeId !== readinessRouteId ||
    readinessAttemptRef.current.retryKey !== retryKey
  ) {
    readinessAttemptRef.current = {
      routeId: readinessRouteId,
      retryKey,
      settled: false,
    };
  }
  const queryKey = JSON.stringify([
    imagesPerPage,
    selectedCategory,
    selectedCollection,
    search,
    sortType,
  ]);
  const currentQueryKeyRef = useRef(queryKey);
  currentQueryKeyRef.current = queryKey;
  const previousQueryKeyRef = useRef(queryKey);
  const previousCollectionRef = useRef(selectedCollection);

  const reportCatalogLoading = useCallback(() => {
    if (readinessEnabled && !readinessAttemptRef.current.settled) {
      reportResource("catalog", "loading", "", readinessRouteId);
    }
  }, [readinessEnabled, readinessRouteId, reportResource]);

  const reportCatalogSettled = useCallback((status, error = "") => {
    if (readinessEnabled) {
      readinessAttemptRef.current.settled = true;
      reportResource("catalog", status, error, readinessRouteId);
    }
  }, [readinessEnabled, readinessRouteId, reportResource]);

  useEffect(() => () => {
    requestControllerRef.current?.abort();
  }, []);

  const requestPage = useCallback(async (page, append, signal, requestId, requestedQueryKey) => {
    const shouldSortExploreCatalog = isExplorePage && sortType === "newest";
    const cachedCatalog = exploreCatalogCacheRef.current;
    let imagesResult;
    let totalImagesResult;
    let totalLikesResult;
    let totalDownloadsResult;
    let totalViewsResult;

    if (shouldSortExploreCatalog && cachedCatalog?.queryKey === requestedQueryKey) {
      totalImagesResult = cachedCatalog.totalImages;
      totalLikesResult = cachedCatalog.totalLikes;
      totalDownloadsResult = cachedCatalog.totalDownloads;
      totalViewsResult = cachedCatalog.totalViews;
      imagesResult = cachedCatalog.images.slice(
        (page - 1) * imagesPerPage,
        page * imagesPerPage
      );
    } else {
      const requestLimit = shouldSortExploreCatalog ? 1000 : imagesPerPage;
      const response = await getImages(
        shouldSortExploreCatalog ? 1 : page,
        requestLimit,
        selectedCategory,
        selectedCollection,
        search,
        sortType,
        signal
      );

      if (
        signal.aborted ||
        requestId !== requestSequenceRef.current ||
        requestedQueryKey !== currentQueryKeyRef.current
      ) {
        return false;
      }

      const data = response?.data;
      const countFields = ["totalImages", "totalLikes", "totalDownloads", "totalViews"];
      if (!data || typeof data !== "object" || !Array.isArray(data.images) ||
          countFields.some((field) => data[field] == null || !Number.isFinite(Number(data[field])))) {
        throw new Error("Image catalogue response was invalid.");
      }
      totalImagesResult = Number(data.totalImages);
      totalLikesResult = Number(data.totalLikes);
      totalDownloadsResult = Number(data.totalDownloads);
      totalViewsResult = Number(data.totalViews);
      imagesResult = [...data.images];

      if (shouldSortExploreCatalog) {
        let catalogPage = 2;

        while (imagesResult.length < totalImagesResult) {
          const nextResponse = await getImages(
            catalogPage,
            requestLimit,
            selectedCategory,
            selectedCollection,
            search,
            sortType,
            signal
          );

          if (
            signal.aborted ||
            requestId !== requestSequenceRef.current ||
            requestedQueryKey !== currentQueryKeyRef.current
          ) {
            return false;
          }

          const nextData = nextResponse?.data;
          if (!nextData || typeof nextData !== "object" || !Array.isArray(nextData.images)) {
            throw new Error("Explore catalogue response was invalid.");
          }
          const nextPageImages = nextData.images;
          if (nextPageImages.length === 0) {
            throw new Error(
              `Failed to load the complete Explore catalog: received ${imagesResult.length} of ${totalImagesResult} assets`
            );
          }

          imagesResult.push(...nextPageImages);
          catalogPage += 1;
        }

        imagesResult = sortAssetsByUploadDate(imagesResult);
        exploreCatalogCacheRef.current = {
          queryKey: requestedQueryKey,
          images: imagesResult,
          totalImages: totalImagesResult,
          totalLikes: totalLikesResult,
          totalDownloads: totalDownloadsResult,
          totalViews: totalViewsResult,
        };
        imagesResult = imagesResult.slice(
          (page - 1) * imagesPerPage,
          page * imagesPerPage
        );
      }
    }

    setImages((currentImages) => (
      append ? mergeImagesById(currentImages, imagesResult) : imagesResult
    ));
    setTotalImages(totalImagesResult);
    setTotalLikes(totalLikesResult);
    setTotalDownloads(totalDownloadsResult);
    setTotalViews(totalViewsResult);
    setTotalPages(
      imagesPerPage > 0
        ? Math.ceil(totalImagesResult / imagesPerPage)
        : 0
    );
    setLoadedPage(page);
    loadedPageQueryKeyRef.current = isExplorePage ? requestedQueryKey : null;
    setLoadMoreError(false);
    reportCatalogSettled("ready");

    if (append) {
      skipPageFetchRef.current = { page, queryKey: requestedQueryKey };
      setCurrentPage(page);
    }

    return true;
  }, [
    imagesPerPage,
    selectedCategory,
    selectedCollection,
    search,
    sortType,
    setImages,
    setTotalImages,
    setTotalLikes,
    setTotalDownloads,
    setTotalViews,
    setTotalPages,
    setCurrentPage,
    isExplorePage,
    reportCatalogSettled,
  ]);

  const fetchImages = useCallback(async () => {
    if (isExplorePage) {
      exploreCatalogCacheRef.current = null;
    }

    requestControllerRef.current?.abort();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;
    setLoading(true);
    reportCatalogLoading();
    setLoadingMore(false);
    loadingMoreRef.current = false;

    try {
      await requestPage(currentPage, false, controller.signal, requestId, queryKey);
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error("Failed to load images", error);
        reportCatalogSettled("error", "Unable to load the images for this page.");
      }
    } finally {
      if (!controller.signal.aborted && requestId === requestSequenceRef.current) {
        setLoading(false);
      }
    }
  }, [currentPage, isExplorePage, queryKey, requestPage, setLoading, reportCatalogLoading, reportCatalogSettled]);

  useEffect(() => {
    const enteredExplorePage = isExplorePage && !previousExplorePageRef.current;
    const exitedExplorePage = !isExplorePage && previousExplorePageRef.current;
    previousExplorePageRef.current = isExplorePage;
    const queryChanged = previousQueryKeyRef.current !== queryKey;
    previousQueryKeyRef.current = queryKey;
    const collectionChanged = previousCollectionRef.current !== selectedCollection;
    previousCollectionRef.current = selectedCollection;
    requestControllerRef.current?.abort();
    const hasExplicitExplorePage = typeof window !== "undefined" && /^\/explore\/\d+$/.test(window.location.pathname);

    if (enteredExplorePage) {
      exploreCatalogCacheRef.current = null;
      skipPageFetchRef.current = null;
      loadingMoreRef.current = false;
      loadedPageQueryKeyRef.current = null;
      setLoadingMore(false);
      setLoadMoreError(false);
      setLoadedPage(0);
      setImages([]);
      setTotalImages(0);
      setTotalPages(1);

      if (!hasExplicitExplorePage && currentPage !== 1) {
        setCurrentPage(1);
        return undefined;
      }
    }

    if (isExplorePage && queryChanged) {
      exploreCatalogCacheRef.current = null;
      skipPageFetchRef.current = null;
      loadingMoreRef.current = false;
      loadedPageQueryKeyRef.current = null;
      setLoadingMore(false);
      setLoadMoreError(false);
      setLoadedPage(0);
      setImages([]);
      setTotalImages(0);
      setTotalPages(1);

      if (!hasExplicitExplorePage && currentPage !== 1) {
        setCurrentPage(1);
        return undefined;
      }
    }

    if (
      !isExplorePage &&
      (exitedExplorePage || collectionChanged || (queryChanged && currentPage !== 1))
    ) {
      setImages([]);
      setTotalImages(0);
      setTotalPages(1);

      if (currentPage !== 1) {
        setCurrentPage(1);
        setLoading(true);
        return undefined;
      }
    }

    if (
      isExplorePage &&
      skipPageFetchRef.current?.page === currentPage &&
      skipPageFetchRef.current?.queryKey === queryKey
    ) {
      skipPageFetchRef.current = null;
      return undefined;
    }

    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;

    if (isExplorePage) {
      setImages([]);
      setLoadedPage(0);
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setLoadMoreError(false);
    }
    setLoading(true);
    reportCatalogLoading();

    const debounceDelay = search.trim() ? 250 : 0;
    const fetchTimeout = window.setTimeout(async () => {
      try {
        await requestPage(currentPage, false, controller.signal, requestId, queryKey);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Failed to load images", error);
          reportCatalogSettled("error", "Unable to load the images for this page.");
        }
      } finally {
        if (!controller.signal.aborted && requestId === requestSequenceRef.current) {
          setLoading(false);
        }
      }
    }, debounceDelay);

    const refreshTimers = new Set();
    const handleAssetUpdate = () => {
      const timer = window.setTimeout(() => {
        refreshTimers.delete(timer);
        fetchImages();
      }, 250);
      refreshTimers.add(timer);
    };

    window.addEventListener("asset-updated", handleAssetUpdate);
    window.addEventListener("asset-refresh", handleAssetUpdate);
    window.addEventListener("asset-updated-detail", handleAssetUpdate);
    window.addEventListener("home-assets-refresh", handleAssetUpdate);

    return () => {
      window.clearTimeout(fetchTimeout);
      refreshTimers.forEach((timer) => window.clearTimeout(timer));
      controller.abort();
      window.removeEventListener("asset-updated", handleAssetUpdate);
      window.removeEventListener("asset-refresh", handleAssetUpdate);
      window.removeEventListener("asset-updated-detail", handleAssetUpdate);
      window.removeEventListener("home-assets-refresh", handleAssetUpdate);
    };
  }, [
    currentPage,
    imagesPerPage,
    selectedCategory,
    selectedCollection,
    search,
    sortType,
    isExplorePage,
    queryKey,
    requestPage,
    fetchImages,
    setImages,
    setLoading,
    setTotalImages,
    setTotalPages,
    setCurrentPage,
    reportCatalogLoading,
    reportCatalogSettled,
    retryKey,
  ]);

  const loadMoreImages = useCallback(async () => {
    if (
      !isExplorePage ||
      loadingMoreRef.current ||
      loadedPage === 0 ||
      loadedPageQueryKeyRef.current !== currentQueryKeyRef.current ||
      loadedPage >= totalPages
    ) {
      return;
    }

    const nextPage = loadedPage + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    requestControllerRef.current?.abort();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestId = ++requestSequenceRef.current;
    const requestedQueryKey = currentQueryKeyRef.current;

    try {
      await requestPage(nextPage, true, controller.signal, requestId, requestedQueryKey);
    } catch (error) {
      if (!controller.signal.aborted && requestId === requestSequenceRef.current) {
        console.error("Failed to load the next image batch", error);
        setLoadMoreError(true);
      }
    } finally {
      if (!controller.signal.aborted && requestId === requestSequenceRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [isExplorePage, loadedPage, totalPages, requestPage]);

  const fetchSingleImage = async (id) => {
    try {
      await axios.put(
        `${API_BASE_URL}/images/${id}/view`
      );

      const response = await axios.get(
        `${API_BASE_URL}/images/${id}`
      );

      setSelectedImage(response.data);

      const related = images
        .filter((image) => (
          image.id !== response.data.id &&
          image.category === response.data.category
        ))
        .slice(0, 4);

      setRelatedImages(related);
      setImages((previousImages) => previousImages.map((image) => (
        Number(image.id) === Number(id)
          ? { ...image, views: response.data.views }
          : image
      )));
    } catch (error) {
      console.error("Failed to load image details", error);
    }
  };

  return {
    fetchImages,
    fetchSingleImage,
    loadMoreImages,
    hasMore: isExplorePage && loadedPage > 0 && loadedPage < totalPages,
    loadingMore,
    loadMoreError,
  };
}
