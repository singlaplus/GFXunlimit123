const assert = require("node:assert/strict");
const test = require("node:test");
const {
  getIpGeolocation,
  getStructuredIpGeolocation,
  getReverseGeolocation,
} = require("../services/ipGeolocation");

test("builds approximate Google Maps links for IPv4 and IPv6 lookups", async () => {
  for (const ipAddress of ["8.8.8.8", "2001:4860:4860::8888"]) {
    let requestedUrl;
    let requestOptions;
    const result = await getIpGeolocation(ipAddress, {
      httpGet: async (url, options) => {
        requestedUrl = url;
        requestOptions = options;
        return {
          data: {
            ip: ipAddress,
            city: "Mountain View",
            region: "California",
            country_name: "United States",
            latitude: "37.422",
            longitude: "-122.084",
          },
        };
      },
    });

    assert.equal(requestedUrl, `https://ipapi.co/${ipAddress}/json/`);
    assert.equal(requestOptions.timeout, 3000);
    assert.equal(result.ipAddress, ipAddress);
    assert.equal(result.location, "Mountain View, California, United States");
    assert.equal(
      result.mapUrl,
      "https://www.google.com/maps/search/?api=1&query=37.422%2C-122.084"
    );
  }
});

test("does not request geolocation for local addresses in production", async () => {
  let requestMade = false;
  const result = await getIpGeolocation("127.0.0.1", {
    allowLocalEgressLookup: false,
    httpGet: async () => {
      requestMade = true;
    },
  });

  assert.equal(requestMade, false);
  assert.deepEqual(result, {
    ipAddress: "127.0.0.1",
    location: "Local network (geo unavailable)",
    mapUrl: null,
  });
});

test("uses the local server's public egress IP for approximate location in development", async () => {
  let requestedUrl;
  const result = await getIpGeolocation("127.0.0.1", {
    allowLocalEgressLookup: true,
    httpGet: async (url) => {
      requestedUrl = url;
      return {
        data: {
          ip: "2001:4860:4860::8888",
          city: "Mountain View",
          region: "California",
          country_name: "United States",
          latitude: 37.42301,
          longitude: -122.083352,
        },
      };
    },
  });

  assert.equal(requestedUrl, "https://ipapi.co/json/");
  assert.equal(result.ipAddress, "2001:4860:4860::8888");
  assert.equal(result.location, "Mountain View, California, United States");
  assert.equal(
    result.mapUrl,
    "https://www.google.com/maps/search/?api=1&query=37.42301%2C-122.083352"
  );
});

test("omits a map link when coordinates are missing or invalid", async () => {
  const result = await getIpGeolocation("8.8.4.4", {
    httpGet: async () => ({
      data: { ip: "8.8.4.4", city: "Public DNS", latitude: 91, longitude: 181 },
    }),
  });

  assert.deepEqual(result, {
    ipAddress: "8.8.4.4",
    location: "Public DNS",
    mapUrl: null,
  });
});

test("returns unknown location when the provider request fails", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const result = await getIpGeolocation("8.8.8.8", {
      httpGet: async () => {
        const error = new Error("request failed");
        error.code = "ECONNABORTED";
        throw error;
      },
    });

    assert.deepEqual(result, {
      ipAddress: "8.8.8.8",
      location: "Unknown location",
      mapUrl: null,
    });
  } finally {
    console.warn = originalWarn;
  }
});

test("returns structured IP location fields for order fallback", async () => {
  const result = await getStructuredIpGeolocation("8.8.8.8", {
    httpGet: async () => ({
      data: {
        ip: "8.8.8.8",
        city: "Mountain View",
        region: "California",
        country_name: "United States",
      },
    }),
  });

  assert.deepEqual(result, {
    country: "United States",
    state: "California",
    city: "Mountain View",
    source: "ip",
    location: "Mountain View, California, United States",
  });
});

test("returns structured browser reverse-geocoded location fields", async () => {
  let requestedUrl;
  let requestOptions;
  const result = await getReverseGeolocation(28.6139, 77.209, {
    httpGet: async (url, options) => {
      requestedUrl = url;
      requestOptions = options;
      return {
        data: {
          address: {
            country: "India",
            state: "Delhi",
            city: "New Delhi",
          },
        },
      };
    },
  });

  assert.equal(requestedUrl, "https://nominatim.openstreetmap.org/reverse");
  assert.equal(requestOptions.params.lat, 28.6139);
  assert.equal(requestOptions.params.lon, 77.209);
  assert.deepEqual(result, {
    country: "India",
    state: "Delhi",
    city: "New Delhi",
    source: "browser",
    location: "New Delhi, Delhi, India",
  });
});
