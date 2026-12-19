import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

maplibregl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

const COUNTRY_SOURCE = "geo-reach-countries";
const COUNTRY_FILL_LAYER = "geo-reach-country-fill";
const COUNTRY_LINE_LAYER = "geo-reach-country-line";
const PROVINCE_SOURCE = "geo-reach-subdivisions";
const PROVINCE_FILL_LAYER = "geo-reach-subdivision-fill";
const PROVINCE_LINE_LAYER = "geo-reach-subdivision-line";
const PROVINCE_LABEL_LAYER = "geo-reach-subdivision-label";
const CITY_HIGHLIGHT_LAYER = "geo-reach-city-highlight";
const UPLOAD_CITY_SOURCE = "geo-reach-upload-cities";
const UPLOAD_CITY_CIRCLE_LAYER = "geo-reach-upload-city-circles";
const UPLOAD_CITY_COUNT_LAYER = "geo-reach-upload-city-counts";
const CITY_NAME_FIELDS = ["name", "name_en", "name:en", "name:latin"];
const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark"
};

const aliasesForCountry = (countryName) => (
  countryName === "United States of America" ? ["United States", "USA", "US"] : [countryName]
);

const normalizeGeoName = (value) => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase()
  .replace(/&/g, "and")
  .replace(/[^a-z0-9]/g, "");

const addLayerBeforeLabels = (map, layer) => {
  const labelLayerId = map.getStyle().layers?.find((item) => item.type === "symbol")?.id;
  if (labelLayerId) map.addLayer(layer, labelLayerId);
  else map.addLayer(layer);
};

export default function GeoReachMap({
  countryFeatures,
  countryRows,
  provinceGeoJson,
  boundaryAttribution,
  boundaryAttributionUrl,
  focusedCountryMetrics,
  isDarkMode,
  mapPosition,
  onMoveEnd,
  onCountryClick,
  onWheelCountry,
  geoColorScale,
  provinceColorScale,
  highlightedCities = [],
  uploadCityFeatures = [],
  showCityHighlights = false,
  showProvinceHighlights = true
}) {
  const containerRef = useRef(null);
  const attributionRef = useRef(null);
  const mapRef = useRef(null);
  const countryFeaturesRef = useRef(countryFeatures);
  const countryCollectionRef = useRef(null);
  const onMoveEndRef = useRef(onMoveEnd);
  const onCountryClickRef = useRef(onCountryClick);
  const onWheelCountryRef = useRef(onWheelCountry);
  const provinceCollectionRef = useRef(null);
  const uploadCityCollection = useMemo(() => ({
    type: "FeatureCollection",
    features: uploadCityFeatures
  }), [uploadCityFeatures]);
  const darkModeRef = useRef(isDarkMode);
  const styleUrlRef = useRef(MAP_STYLES[isDarkMode ? "dark" : "light"]);
  const highlightedCityNamesRef = useRef([]);
  const showCityHighlightsRef = useRef(showCityHighlights);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapStyleRevision, setMapStyleRevision] = useState(0);
  const [mapError, setMapError] = useState("");
  const [showAttribution, setShowAttribution] = useState(false);

  const countryCollection = useMemo(() => ({
    type: "FeatureCollection",
    features: countryFeatures.map((feature) => {
      const countryName = feature.properties?.name || "";
      const aliases = aliasesForCountry(countryName).map((name) => name.toLowerCase());
      const row = countryRows.find((item) => aliases.includes(String(item.country || "").toLowerCase()));
      const orders = Number(row?.orders || 0);
      return {
        ...feature,
        properties: {
          ...feature.properties,
          orderCount: orders,
          orderColor: geoColorScale(orders)
        }
      };
    })
  }), [countryFeatures, countryRows, geoColorScale]);

  const provinceCollection = useMemo(() => {
    if (!provinceGeoJson) return null;
    return {
      ...provinceGeoJson,
      features: provinceGeoJson.features.map((feature) => {
        const name = feature.properties?.shapeName || feature.properties?.shapeNameAlt || "Subdivision";
        const orders = Array.from(focusedCountryMetrics?.states?.entries() || [])
          .find(([stateName]) => normalizeGeoName(stateName) === normalizeGeoName(name))?.[1] || 0;
        return {
          ...feature,
          properties: {
            ...feature.properties,
            orderCount: orders,
            orderColor: (provinceColorScale || geoColorScale)(orders)
          }
        };
      })
    };
  }, [provinceGeoJson, focusedCountryMetrics, geoColorScale, provinceColorScale]);
  const normalizedCityNames = useMemo(() => Array.from(new Set(
    highlightedCities.flatMap((city) => {
      const name = String(city || "").trim();
      if (!name) return [];
      const aliases = [name, name.replace(/\s+(city|town|village)$/i, "")];
      return aliases.map((alias) => alias.trim().toLocaleLowerCase()).filter(Boolean);
    })
  )), [highlightedCities]);
  const normalizedCityNameKey = normalizedCityNames.join("|");

  countryFeaturesRef.current = countryFeatures;
  countryCollectionRef.current = countryCollection;
  onMoveEndRef.current = onMoveEnd;
  onCountryClickRef.current = onCountryClick;
  onWheelCountryRef.current = onWheelCountry;
  provinceCollectionRef.current = provinceCollection;
  darkModeRef.current = isDarkMode;
  highlightedCityNamesRef.current = normalizedCityNames;
  showCityHighlightsRef.current = showCityHighlights;

  useEffect(() => {
    if (!containerRef.current) return undefined;

    let map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrlRef.current,
        center: [0, 0],
        zoom: 0,
        minZoom: 0,
        maxZoom: 18,
        renderWorldCopies: false,
        attributionControl: false
      });
    } catch (error) {
      console.error("Failed to initialize the Geo Reach map.", error);
      setMapError("The interactive map could not be initialized.");
      return undefined;
    }

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const addCountryLayers = () => {
      if (!map.getStyle()?.layers?.length) return;
      try {
        if (!map.getSource(COUNTRY_SOURCE)) {
          map.addSource(COUNTRY_SOURCE, { type: "geojson", data: countryCollectionRef.current });
        }
        if (!map.getLayer(COUNTRY_FILL_LAYER)) {
          addLayerBeforeLabels(map, {
            id: COUNTRY_FILL_LAYER,
            type: "fill",
            source: COUNTRY_SOURCE,
            paint: {
              "fill-color": ["get", "orderColor"],
              "fill-opacity": provinceCollectionRef.current
                ? 0
                : ["case", [">", ["get", "orderCount"], 0], 0.46, 0.015]
            }
          });
        }
        if (!map.getLayer(COUNTRY_LINE_LAYER)) {
          addLayerBeforeLabels(map, {
            id: COUNTRY_LINE_LAYER,
            type: "line",
            source: COUNTRY_SOURCE,
            paint: {
              "line-color": darkModeRef.current ? "#64748b" : "#cbd5e1",
              "line-width": 0.55
            }
          });
        }
        if (!map.getSource(PROVINCE_SOURCE)) {
          const currentProvinceCollection = provinceCollectionRef.current;
          if (currentProvinceCollection) {
            addProvinceLayers(currentProvinceCollection);
          }
        }
        setMapLoaded(true);
        setMapStyleRevision((revision) => revision + 1);
        setMapError("");
      } catch (error) {
        console.error("Failed to add Geo Reach map layers.", error);
        setMapError("Map details could not be displayed.");
      }
    };

    const handleMoveEnd = () => {
      const center = map.getCenter();
      onMoveEndRef.current({
        coordinates: [center.lng, center.lat],
        zoom: map.getZoom()
      });
    };

    const handleWheel = (event) => {
      if (!map.getLayer(COUNTRY_FILL_LAYER)) return;
      const canvasBounds = map.getCanvas().getBoundingClientRect();
      const point = [
        event.originalEvent.clientX - canvasBounds.left,
        event.originalEvent.clientY - canvasBounds.top
      ];
      const features = map.queryRenderedFeatures(point, { layers: [COUNTRY_FILL_LAYER] });
      onWheelCountryRef.current(features[0]?.properties?.name || null);
    };

    const handleCountryClick = (event) => {
      if (!map.getLayer(COUNTRY_FILL_LAYER)) return;
      const countryName = map.queryRenderedFeatures(event.point, { layers: [COUNTRY_FILL_LAYER] })[0]?.properties?.name;
      const feature = countryFeaturesRef.current.find((item) => item.properties?.name === countryName);
      if (feature) onCountryClickRef.current(feature);
    };

    map.on("style.load", addCountryLayers);
    map.on("moveend", handleMoveEnd);
    map.on("wheel", handleWheel);
    map.on("click", handleCountryClick);
    map.once("load", addCountryLayers);
    map.on("error", (event) => {
      if (!event.sourceId && !event.tile && !map.isStyleLoaded()) {
        console.error("Failed to load the Geo Reach map style or tiles.", event.error);
        setMapError("Map tiles could not be loaded. Check your internet connection and try again.");
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  const addProvinceLayers = (data) => {
    const map = mapRef.current;
    if (!map || !map.getStyle()?.layers?.length) return;
    if (!map.getSource(PROVINCE_SOURCE)) {
      map.addSource(PROVINCE_SOURCE, { type: "geojson", data });
    } else {
      map.getSource(PROVINCE_SOURCE).setData(data);
    }

    if (!map.getLayer(PROVINCE_FILL_LAYER)) {
      addLayerBeforeLabels(map, {
        id: PROVINCE_FILL_LAYER,
        type: "fill",
        source: PROVINCE_SOURCE,
        paint: {
          "fill-color": ["get", "orderColor"],
          "fill-opacity": showCityHighlightsRef.current
            ? 0
            : ["case", [">", ["get", "orderCount"], 0], 0.52, 0]
        }
      });
    }
    if (!map.getLayer(PROVINCE_LINE_LAYER)) {
      addLayerBeforeLabels(map, {
        id: PROVINCE_LINE_LAYER,
        type: "line",
        source: PROVINCE_SOURCE,
        paint: {
          "line-color": darkModeRef.current ? "#fb7185" : "#be123c",
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 8, 1.6]
        }
      });
    }
    if (!map.getLayer(PROVINCE_LABEL_LAYER)) {
      map.addLayer({
        id: PROVINCE_LABEL_LAYER,
        type: "symbol",
        source: PROVINCE_SOURCE,
        minzoom: 4,
        layout: {
          "text-field": ["coalesce", ["get", "shapeName"], ["get", "shapeNameAlt"], ""],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 4, 9, 8, 13],
          "text-padding": 2,
          "text-allow-overlap": false
        },
        paint: {
          "text-color": darkModeRef.current ? "#f8fafc" : "#334155",
          "text-halo-color": darkModeRef.current ? "#071224" : "#ffffff",
          "text-halo-width": 1.2
        }
      });
    }
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getSource(COUNTRY_SOURCE)) return;
    map.getSource(COUNTRY_SOURCE).setData(countryCollection);
  }, [countryCollection, mapLoaded, mapStyleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getStyle()?.layers?.length) return;
    if (!provinceCollection) {
      [PROVINCE_LABEL_LAYER, PROVINCE_LINE_LAYER, PROVINCE_FILL_LAYER].forEach((layerId) => {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
      });
      if (map.getSource(PROVINCE_SOURCE)) map.removeSource(PROVINCE_SOURCE);
    } else {
      addProvinceLayers(provinceCollection);
    }
    if (map.getLayer(COUNTRY_FILL_LAYER)) {
      map.setPaintProperty(
        COUNTRY_FILL_LAYER,
        "fill-opacity",
        provinceCollection ? 0 : ["case", [">", ["get", "orderCount"], 0], 0.46, 0.015]
      );
    }
    if (map.getLayer(PROVINCE_FILL_LAYER)) {
      map.setPaintProperty(
        PROVINCE_FILL_LAYER,
        "fill-opacity",
        showProvinceHighlights && !showCityHighlights
          ? ["case", [">", ["get", "orderCount"], 0], 0.52, 0]
          : 0
      );
    }
  }, [provinceCollection, mapLoaded, mapStyleRevision, showCityHighlights, showProvinceHighlights]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getStyle()?.layers?.length) return;
    if (map.getLayer(CITY_HIGHLIGHT_LAYER)) map.removeLayer(CITY_HIGHLIGHT_LAYER);
    if (!showCityHighlights || !highlightedCityNamesRef.current.length) return;

    const style = map.getStyle();
    const cityLabelLayer = style.layers.find((layer) => (
      layer.type === "symbol" &&
      layer["source-layer"] === "place" &&
      layer.id.toLocaleLowerCase().includes("city")
    ));
    if (!cityLabelLayer || style.sources?.[cityLabelLayer.source]?.type !== "vector") return;

    const matchingNameExpressions = CITY_NAME_FIELDS.map((field) => [
      "match",
      ["downcase", ["to-string", ["get", field]]],
      highlightedCityNamesRef.current,
      true,
      false
    ]);
    map.addLayer({
      id: CITY_HIGHLIGHT_LAYER,
      type: "circle",
      source: cityLabelLayer.source,
      "source-layer": cityLabelLayer["source-layer"],
      filter: [
        "all",
        ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
        ["any", ...matchingNameExpressions]
      ],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 5, 9, 7],
        "circle-color": "#dc2626",
        "circle-opacity": 0.96,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2
      }
    }, cityLabelLayer.id);
  }, [mapLoaded, mapStyleRevision, showCityHighlights, normalizedCityNameKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getStyle()?.layers?.length) return;

    try {
      if (!uploadCityCollection.features.length) {
        [UPLOAD_CITY_COUNT_LAYER, UPLOAD_CITY_CIRCLE_LAYER].forEach((layerId) => {
          if (map.getLayer(layerId)) map.removeLayer(layerId);
        });
        if (map.getSource(UPLOAD_CITY_SOURCE)) map.removeSource(UPLOAD_CITY_SOURCE);
        return;
      }

      if (!map.getSource(UPLOAD_CITY_SOURCE)) {
        map.addSource(UPLOAD_CITY_SOURCE, { type: "geojson", data: uploadCityCollection });
      } else {
        map.getSource(UPLOAD_CITY_SOURCE).setData(uploadCityCollection);
      }
      if (!map.getLayer(UPLOAD_CITY_CIRCLE_LAYER)) {
        map.addLayer({
          id: UPLOAD_CITY_CIRCLE_LAYER,
          type: "circle",
          source: UPLOAD_CITY_SOURCE,
          minzoom: 5,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 6, 9, 9, 13, 12],
            "circle-color": ["get", "uploadColor"],
            "circle-opacity": 0.96,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 2
          }
        });
      }
      if (!map.getLayer(UPLOAD_CITY_COUNT_LAYER)) {
        map.addLayer({
          id: UPLOAD_CITY_COUNT_LAYER,
          type: "symbol",
          source: UPLOAD_CITY_SOURCE,
          minzoom: 5,
          layout: {
            "text-field": ["to-string", ["get", "uploadCount"]],
            "text-font": ["Noto Sans Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 5, 9, 9, 11],
            "text-allow-overlap": true,
            "text-ignore-placement": true
          },
          paint: {
            "text-color": "#ffffff",
            "text-halo-color": "#7f1d1d",
            "text-halo-width": 1.2
          }
        });
      }
    } catch (error) {
      console.error("Failed to add upload city counts to the Geo Reach map.", error);
      setMapError("City upload counts could not be displayed.");
    }
  }, [uploadCityCollection, mapLoaded, mapStyleRevision]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const center = map.getCenter();
    const positionChanged = (
      Math.abs(center.lng - mapPosition.coordinates[0]) > 0.0001 ||
      Math.abs(center.lat - mapPosition.coordinates[1]) > 0.0001 ||
      Math.abs(map.getZoom() - mapPosition.zoom) > 0.001
    );
    if (positionChanged) {
      if (
        mapPosition.coordinates[0] === 0 &&
        mapPosition.coordinates[1] === 0 &&
        mapPosition.zoom === 0
      ) {
        map.stop();
        map.jumpTo({
          center: mapPosition.coordinates,
          zoom: mapPosition.zoom
        });
      } else {
        map.easeTo({
          center: mapPosition.coordinates,
          zoom: mapPosition.zoom,
          duration: 700
        });
      }
    }
  }, [mapPosition, mapLoaded]);

  useEffect(() => {
    const map = mapRef.current;
    const style = MAP_STYLES[isDarkMode ? "dark" : "light"];
    if (!map || styleUrlRef.current === style) return;
    styleUrlRef.current = style;
    setMapLoaded(false);
    map.setStyle(style);
  }, [isDarkMode]);

  useEffect(() => {
    if (!showAttribution) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (!attributionRef.current?.contains(event.target)) setShowAttribution(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setShowAttribution(false);
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAttribution]);

  return (
    <>
      <div
        ref={containerRef}
        style={{ position: "absolute", inset: 0 }}
      />
      <div
        ref={attributionRef}
        style={{
          position: "absolute",
          left: "8px",
          bottom: "8px",
          zIndex: 2
        }}
      >
        {showAttribution && (
          <div
            role="dialog"
            aria-label="Map data attribution"
            style={{
              position: "absolute",
              left: 0,
              bottom: "34px",
              width: "max-content",
              maxWidth: "min(340px, calc(100vw - 48px))",
              padding: "8px 10px",
              borderRadius: "6px",
              background: isDarkMode ? "#0f172a" : "#ffffff",
              color: isDarkMode ? "#e2e8f0" : "#475569",
              fontSize: "11px",
              lineHeight: "16px",
              boxShadow: "0 2px 8px rgba(15, 23, 42, 0.2)"
            }}
          >
            <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer" style={{ color: "inherit" }}>© OpenMapTiles</a>
            {" · "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" style={{ color: "inherit" }}>© OpenStreetMap contributors</a>
            {boundaryAttribution && (
              <>
                {" · "}
                <a href={boundaryAttributionUrl || "https://www.geoboundaries.org/"} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>
                  {boundaryAttribution}
                </a>
              </>
            )}
          </div>
        )}
        <button
          className="gfx-analytics__map-credit-button"
          type="button"
          aria-label={showAttribution ? "Hide map credits" : "Show map credits"}
          aria-expanded={showAttribution}
          title={showAttribution ? "Hide map credits" : "Show map credits"}
          onClick={() => setShowAttribution((current) => !current)}
          style={{
            width: "5px",
            height: "5px",
            padding: 0,
            border: "1px solid rgba(15, 23, 42, 0.25)",
            borderRadius: "50%",
            background: isDarkMode ? "#0f172a" : "#ffffff",
            color: isDarkMode ? "#e2e8f0" : "#334155",
            fontSize: "2px",
            fontWeight: 700,
            fontStyle: "italic",
            lineHeight: 1,
            cursor: "pointer",
            boxShadow: "0 1px 4px rgba(15, 23, 42, 0.2)"
          }}
        >
          i
        </button>
      </div>
      {mapError && (
        <div
          role="alert"
          style={{
            position: "absolute",
            left: "12px",
            bottom: "12px",
            maxWidth: "min(360px, calc(100% - 24px))",
            padding: "8px 10px",
            borderRadius: "8px",
            background: "#fff",
            color: "#b91c1c",
            fontSize: "0.78rem",
            boxShadow: "0 2px 8px rgba(15, 23, 42, 0.16)"
          }}
        >
          {mapError}
        </div>
      )}
    </>
  );
}
