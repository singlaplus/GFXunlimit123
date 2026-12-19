const fs = require("node:fs");
const path = require("node:path");
const { isIP } = require("node:net");
const AdmZip = require("adm-zip");
const { IP2Region } = require("ip2region/node");

const GEO_NAMES_DIRECTORY = path.join(__dirname, "..", "data", "geonames");
const MAX_NEAREST_CITY_DISTANCE_KM = 75;

let geoNamesData;
let ipSearcher;

const normalizeName = (value) => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase()
  .replace(/&/g, "and")
  .replace(/[^a-z0-9]/g, "");

const usableName = (value) => {
  const name = String(value || "").trim();
  return name && !["0", "-", "unknown"].includes(name.toLocaleLowerCase()) ? name : "";
};

const getGeoNamesData = () => {
  if (geoNamesData) return geoNamesData;

  const countriesByCode = new Map();
  for (const line of fs.readFileSync(path.join(GEO_NAMES_DIRECTORY, "countryInfo.txt"), "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const fields = line.split("\t");
    if (fields[0] && fields[4]) countriesByCode.set(fields[0], fields[4]);
  }

  const statesByCode = new Map();
  for (const line of fs.readFileSync(path.join(GEO_NAMES_DIRECTORY, "admin1CodesASCII.txt"), "utf8").split(/\r?\n/)) {
    if (!line) continue;
    const [code, name] = line.split("\t");
    if (code && name) statesByCode.set(code, name);
  }

  const cityArchive = new AdmZip(path.join(GEO_NAMES_DIRECTORY, "cities5000.zip"));
  const cityEntry = cityArchive.getEntry("cities5000.txt");
  if (!cityEntry) throw new Error("GeoNames city archive does not contain cities5000.txt.");

  const cities = [];
  const citiesByName = new Map();
  for (const line of cityArchive.readAsText(cityEntry).split(/\r?\n/)) {
    if (!line) continue;
    const fields = line.split("\t");
    const latitude = Number(fields[4]);
    const longitude = Number(fields[5]);
    const countryCode = fields[8];
    if (!fields[1] || !countryCode || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    const city = {
      name: fields[1],
      asciiName: fields[2],
      country: countriesByCode.get(countryCode) || countryCode,
      countryCode,
      state: statesByCode.get(`${countryCode}.${fields[10]}`) || "",
      latitude,
      longitude
    };
    cities.push(city);
    for (const name of [city.name, city.asciiName]) {
      const key = normalizeName(name);
      if (!key) continue;
      const matches = citiesByName.get(key) || [];
      matches.push(city);
      citiesByName.set(key, matches);
    }
  }

  geoNamesData = { cities, citiesByName };
  return geoNamesData;
};

const validCoordinates = (latitude, longitude) => (
  Number.isFinite(latitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  Number.isFinite(longitude) &&
  longitude >= -180 &&
  longitude <= 180
);

const findNearestCity = (latitude, longitude, cities) => {
  let nearest = null;
  let nearestDistanceSquared = Number.POSITIVE_INFINITY;
  const longitudeScale = 111.32 * Math.cos((latitude * Math.PI) / 180);

  for (const city of cities) {
    const latitudeDistance = (city.latitude - latitude) * 110.574;
    let longitudeDifference = Math.abs(city.longitude - longitude);
    if (longitudeDifference > 180) longitudeDifference = 360 - longitudeDifference;
    const longitudeDistance = longitudeDifference * longitudeScale;
    const distanceSquared = latitudeDistance ** 2 + longitudeDistance ** 2;
    if (distanceSquared < nearestDistanceSquared) {
      nearest = city;
      nearestDistanceSquared = distanceSquared;
    }
  }

  return nearest && nearestDistanceSquared <= MAX_NEAREST_CITY_DISTANCE_KM ** 2 ? nearest : null;
};

const resolveBrowserLocation = (browserLocation) => {
  const latitude = Number(browserLocation?.latitude);
  const longitude = Number(browserLocation?.longitude);
  if (!validCoordinates(latitude, longitude)) return null;

  const city = findNearestCity(latitude, longitude, getGeoNamesData().cities);
  if (!city) return null;

  return {
    country: city.country,
    state: city.state || null,
    city: city.name,
    latitude: city.latitude,
    longitude: city.longitude
  };
};

const findCityByLocation = ({ cityName, countryName, countryCode, stateName }, data) => {
  const candidates = data.citiesByName.get(normalizeName(cityName)) || [];
  return candidates.find((candidate) => (
    (!countryCode || candidate.countryCode.toLocaleLowerCase() === countryCode.toLocaleLowerCase()) &&
    (!countryName || normalizeName(candidate.country) === normalizeName(countryName)) &&
    (!stateName || normalizeName(candidate.state) === normalizeName(stateName))
  )) || candidates.find((candidate) => (
    (!countryCode || candidate.countryCode.toLocaleLowerCase() === countryCode.toLocaleLowerCase()) &&
    (!countryName || normalizeName(candidate.country) === normalizeName(countryName))
  )) || null;
};

const getIpSearcher = () => {
  if (!ipSearcher) ipSearcher = new IP2Region();
  return ipSearcher;
};

const resolveIpLocation = (ipAddress) => {
  const normalizedIp = String(ipAddress || "").trim().replace(/^::ffff:/i, "");
  if (!isIP(normalizedIp)) return null;

  const result = getIpSearcher().lookup(normalizedIp);
  if (!result) return null;

  const countryName = usableName(result.country?.name);
  const countryCode = usableName(result.country?.code);
  const stateName = usableName(result.subdivisions?.[0]?.name);
  const cityName = usableName(result.city?.name);
  if (!countryName && !stateName && !cityName) return null;

  const city = cityName
    ? findCityByLocation({ cityName, countryName, countryCode, stateName }, getGeoNamesData())
    : null;

  return {
    country: countryName || city?.country || "Unknown",
    state: stateName || city?.state || null,
    city: cityName || null,
    latitude: city?.latitude ?? null,
    longitude: city?.longitude ?? null
  };
};

const resolveUploadLocation = (
  { browserLocation, ipAddress } = {},
  {
    resolveBrowser = resolveBrowserLocation,
    resolveIp = resolveIpLocation
  } = {}
) => {
  const browserResult = resolveBrowser(browserLocation);
  if (browserResult) return { ...browserResult, source: "browser" };

  const ipResult = resolveIp(ipAddress);
  if (ipResult) return { ...ipResult, source: "ip" };

  return {
    country: null,
    state: null,
    city: null,
    latitude: null,
    longitude: null,
    source: "unknown"
  };
};

module.exports = {
  resolveBrowserLocation,
  resolveIpLocation,
  resolveUploadLocation
};
