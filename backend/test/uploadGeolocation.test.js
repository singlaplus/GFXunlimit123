const test = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveBrowserLocation,
  resolveUploadLocation
} = require("../services/uploadGeolocation");

test("resolves browser coordinates to their nearest GeoNames city", () => {
  const location = resolveBrowserLocation({ latitude: 42.46372, longitude: 1.49129 });

  assert.equal(location.country, "Andorra");
  assert.equal(location.city, "Sant Julià de Lòria");
  assert.equal(location.state, "Sant Julià de Loria");
  assert.equal(location.latitude, 42.46372);
});

test("uses browser location before IP location", () => {
  const location = resolveUploadLocation(
    { browserLocation: { latitude: 1, longitude: 2 }, ipAddress: "203.0.113.1" },
    {
      resolveBrowser: () => ({ country: "Browser Country", city: "Browser City" }),
      resolveIp: () => {
        throw new Error("IP fallback should not run when browser location resolves.");
      }
    }
  );

  assert.equal(location.source, "browser");
  assert.equal(location.country, "Browser Country");
});

test("uses IP location when browser location is unavailable", () => {
  const location = resolveUploadLocation(
    { browserLocation: null, ipAddress: "203.0.113.1" },
    {
      resolveBrowser: () => null,
      resolveIp: () => ({ country: "IP Country", state: "IP State", city: "IP City" })
    }
  );

  assert.equal(location.source, "ip");
  assert.equal(location.country, "IP Country");
});
