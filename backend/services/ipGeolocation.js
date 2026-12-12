const axios = require("axios");
const { isIP } = require("node:net");

const GEOLOCATION_TIMEOUT_MS = 3000;
const REVERSE_GEOLOCATION_TIMEOUT_MS = 5000;
const LOCAL_NETWORK_LOCATION = "Local network (geo unavailable)";

const isPrivateIp = (ipAddress, version) => {
  const normalizedIp = ipAddress.toLowerCase();

  if (version === 4) {
    const [first, second] = normalizedIp.split(".").map(Number);
    return first === 0
      || first === 10
      || first === 127
      || (first === 169 && second === 254)
      || (first === 172 && second >= 16 && second <= 31)
      || (first === 192 && second === 168)
      || (first === 100 && second >= 64 && second <= 127);
  }

  return normalizedIp === "::"
    || normalizedIp === "::1"
    || /^f[cd]/.test(normalizedIp)
    || /^fe[89ab]/.test(normalizedIp);
};

const createGoogleMapsUrl = (latitude, longitude) => (
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
);

const getStructuredIpGeolocation = async (
  ipAddress,
  {
    httpGet = axios.get,
    allowLocalEgressLookup = process.env.NODE_ENV !== "production",
  } = {}
) => {
  const normalizedIp = String(ipAddress || "").replace(/^::ffff:/i, "").trim();
  const ipVersion = isIP(normalizedIp);

  if (!ipVersion) {
    return { country: "", state: "", city: "", source: "ip", location: "Unknown location" };
  }
  const isLocalAddress = isPrivateIp(normalizedIp, ipVersion);
  if (isLocalAddress && !allowLocalEgressLookup) {
    return { country: "", state: "", city: "", source: "ip", location: LOCAL_NETWORK_LOCATION };
  }

  try {
    const lookupUrl = isLocalAddress
      ? "https://ipapi.co/json/"
      : `https://ipapi.co/${normalizedIp}/json/`;
    const response = await httpGet(lookupUrl, {
      timeout: GEOLOCATION_TIMEOUT_MS,
    });
    const data = response.data || {};
    const responseIp = String(data.ip || "").trim();
    const responseIpVersion = isIP(responseIp);
    if (isLocalAddress && (!responseIpVersion || isPrivateIp(responseIp, responseIpVersion))) {
      return { country: "", state: "", city: "", source: "ip", location: LOCAL_NETWORK_LOCATION };
    }

    return {
      country: String(data.country_name || "").trim(),
      state: String(data.region || "").trim(),
      city: String(data.city || "").trim(),
      source: "ip",
      location: [data.city, data.region, data.country_name].filter(Boolean).join(", ") || "Unknown location",
    };
  } catch (error) {
    const reason = error?.response?.status
      ? `HTTP ${error.response.status}`
      : error?.code || "request error";
    console.warn(`IP geolocation lookup failed (${reason}).`);
    return { country: "", state: "", city: "", source: "ip", location: "Unknown location" };
  }
};

const getReverseGeolocation = async (
  latitude,
  longitude,
  { httpGet = axios.get } = {}
) => {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90
    || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { country: "", state: "", city: "", source: "browser", location: "Unknown location" };
  }

  try {
    const response = await httpGet("https://nominatim.openstreetmap.org/reverse", {
      params: {
        format: "jsonv2",
        lat,
        lon,
        zoom: 10,
        addressdetails: 1,
        "accept-language": "en",
      },
      timeout: REVERSE_GEOLOCATION_TIMEOUT_MS,
      headers: {
        "User-Agent": "GFXunlimit/1.0 (location resolution)",
      },
    });
    const address = response.data?.address || {};
    const country = String(address.country || "").trim();
    const state = String(address.state || address.province || address.region || "").trim();
    const city = String(address.city || address.town || address.village || address.municipality || "").trim();
    return {
      country,
      state,
      city,
      source: "browser",
      location: [city, state, country].filter(Boolean).join(", ") || "Unknown location",
    };
  } catch (error) {
    const reason = error?.response?.status
      ? `HTTP ${error.response.status}`
      : error?.code || "request error";
    console.warn(`Reverse geolocation lookup failed (${reason}).`);
    return { country: "", state: "", city: "", source: "browser", location: "Unknown location" };
  }
};

const getIpGeolocation = async (
  ipAddress,
  {
    httpGet = axios.get,
    allowLocalEgressLookup = process.env.NODE_ENV !== "production",
  } = {}
) => {
  const normalizedIp = String(ipAddress || "").replace(/^::ffff:/i, "").trim();
  const ipVersion = isIP(normalizedIp);

  if (!ipVersion) {
    return { ipAddress: normalizedIp, location: "Unknown location", mapUrl: null };
  }
  const isLocalAddress = isPrivateIp(normalizedIp, ipVersion);
  if (isLocalAddress && !allowLocalEgressLookup) {
    return { ipAddress: normalizedIp, location: LOCAL_NETWORK_LOCATION, mapUrl: null };
  }

  try {
    const lookupUrl = isLocalAddress
      ? "https://ipapi.co/json/"
      : `https://ipapi.co/${normalizedIp}/json/`;
    const response = await httpGet(lookupUrl, {
      timeout: GEOLOCATION_TIMEOUT_MS,
    });
    const data = response.data || {};
    const responseIp = String(data.ip || "").trim();
    const responseIpVersion = isIP(responseIp);

    if (isLocalAddress && (!responseIpVersion || isPrivateIp(responseIp, responseIpVersion))) {
      return { ipAddress: normalizedIp, location: LOCAL_NETWORK_LOCATION, mapUrl: null };
    }

    const location = [data.city, data.region, data.country_name]
      .filter(Boolean)
      .join(", ") || "Unknown location";
    const latitude = data.latitude == null || String(data.latitude).trim() === ""
      ? Number.NaN
      : Number(data.latitude);
    const longitude = data.longitude == null || String(data.longitude).trim() === ""
      ? Number.NaN
      : Number(data.longitude);
    const hasValidCoordinates = Number.isFinite(latitude)
      && latitude >= -90
      && latitude <= 90
      && Number.isFinite(longitude)
      && longitude >= -180
      && longitude <= 180;

    return {
      ipAddress: responseIpVersion && !isPrivateIp(responseIp, responseIpVersion)
        ? responseIp
        : normalizedIp,
      location,
      mapUrl: hasValidCoordinates ? createGoogleMapsUrl(latitude, longitude) : null,
    };
  } catch (error) {
    const reason = error?.response?.status
      ? `HTTP ${error.response.status}`
      : error?.code || "request error";
    console.warn(`IP geolocation lookup failed (${reason}).`);
    return {
      ipAddress: normalizedIp,
      location: isLocalAddress ? LOCAL_NETWORK_LOCATION : "Unknown location",
      mapUrl: null,
    };
  }
};

module.exports = {
  getIpGeolocation,
  getStructuredIpGeolocation,
  getReverseGeolocation,
};
