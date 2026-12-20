const { createHash } = require("node:crypto");
const {
  getReverseGeolocation,
  getStructuredIpGeolocation,
} = require("./ipGeolocation");

const LOCATION_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_LOCATION_CACHE_ENTRIES = 2000;
const locationCache = new Map();

const isCompleteLocation = (location) => Boolean(
  String(location?.country || "").trim() &&
  String(location?.state || "").trim() &&
  String(location?.city || "").trim()
);

const createLocationCacheKey = (browserLocation, ipAddress) => {
  const latitude = Number(browserLocation?.latitude);
  const longitude = Number(browserLocation?.longitude);
  const hasBrowserCoordinates =
    browserLocation?.latitude !== undefined &&
    browserLocation?.longitude !== undefined &&
    String(browserLocation.latitude).trim() !== "" &&
    String(browserLocation.longitude).trim() !== "" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
  const locationKey = hasBrowserCoordinates
    ? `browser:${latitude.toFixed(3)}:${longitude.toFixed(3)}`
    : `ip:${String(ipAddress || "").trim()}`;
  return createHash("sha256").update(locationKey).digest("hex");
};

const resolveDownloadLocation = async (
  { browserLocation, ipAddress },
  { httpGet } = {}
) => {
  const cacheKey = createLocationCacheKey(browserLocation, ipAddress);
  if (!httpGet) {
    const cachedLocation = locationCache.get(cacheKey);
    if (cachedLocation && cachedLocation.expiresAt > Date.now()) return cachedLocation.location;
    if (cachedLocation) locationCache.delete(cacheKey);
  }
  const cacheLocation = (location) => {
    if (!httpGet && isCompleteLocation(location)) {
      if (locationCache.size >= MAX_LOCATION_CACHE_ENTRIES) {
        locationCache.delete(locationCache.keys().next().value);
      }
      locationCache.set(cacheKey, {
        location,
        expiresAt: Date.now() + LOCATION_CACHE_TTL_MS,
      });
    }
    return location;
  };

  const latitude = Number(browserLocation?.latitude);
  const longitude = Number(browserLocation?.longitude);
  const hasBrowserCoordinates =
    browserLocation?.latitude !== undefined &&
    browserLocation?.longitude !== undefined &&
    String(browserLocation.latitude).trim() !== "" &&
    String(browserLocation.longitude).trim() !== "" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;

  if (hasBrowserCoordinates) {
    const options = httpGet ? { httpGet } : undefined;
    const browserResolved = await getReverseGeolocation(latitude, longitude, options);
    if (isCompleteLocation(browserResolved)) return cacheLocation(browserResolved);
  }

  const options = httpGet ? { httpGet } : undefined;
  const ipResolved = await getStructuredIpGeolocation(ipAddress, options);
  const location = isCompleteLocation(ipResolved)
    ? ipResolved
    : { country: "", state: "", city: "" };
  return cacheLocation(location);
};

module.exports = { resolveDownloadLocation };
