const assert = require("node:assert/strict");
const test = require("node:test");
const { resolveDownloadLocation } = require("../services/downloadLocation");

test("prefers browser geolocation when it resolves a complete location", async () => {
  const requestedUrls = [];
  const location = await resolveDownloadLocation({
    browserLocation: { latitude: 30.3398, longitude: 76.3869 },
    ipAddress: "8.8.8.8",
  }, {
    httpGet: async (url) => {
      requestedUrls.push(url);
      return {
        data: {
          address: { country: "India", state: "Punjab", city: "Patiala" },
        },
      };
    },
  });

  assert.deepEqual(location, {
    country: "India",
    state: "Punjab",
    city: "Patiala",
    source: "browser",
    location: "Patiala, Punjab, India",
  });
  assert.deepEqual(requestedUrls, ["https://nominatim.openstreetmap.org/reverse"]);
});

test("falls back to IP geolocation when browser location is unavailable or incomplete", async () => {
  const requestedUrls = [];
  const location = await resolveDownloadLocation({
    browserLocation: { latitude: 30.3398, longitude: 76.3869 },
    ipAddress: "8.8.8.8",
  }, {
    httpGet: async (url) => {
      requestedUrls.push(url);
      if (url.includes("nominatim")) {
        return { data: { address: { country: "India", state: "Punjab" } } };
      }
      return {
        data: {
          city: "Mountain View",
          region: "California",
          country_name: "United States",
          ip: "8.8.8.8",
        },
      };
    },
  });

  assert.deepEqual(location, {
    country: "United States",
    state: "California",
    city: "Mountain View",
    source: "ip",
    location: "Mountain View, California, United States",
  });
  assert.deepEqual(requestedUrls, [
    "https://nominatim.openstreetmap.org/reverse",
    "https://ipapi.co/8.8.8.8/json/",
  ]);
});

test("returns empty location fields when neither provider resolves a full location", async () => {
  const location = await resolveDownloadLocation({
    browserLocation: null,
    ipAddress: "8.8.8.8",
  }, {
    httpGet: async () => ({ data: { ip: "8.8.8.8" } }),
  });

  assert.deepEqual(location, { country: "", state: "", city: "" });
});
