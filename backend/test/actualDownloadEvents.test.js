const test = require("node:test");
const assert = require("node:assert/strict");
const { recordActualDownloadEvent } = require("../services/actualDownloadEvents");

test("records every successful order or subscription download as a separate event", async () => {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows: [] };
    },
  };

  await recordActualDownloadEvent(pool, {
    userId: 7,
    imageId: 12,
    orderId: 31,
    country: "India",
    state: "Punjab",
    city: "Patiala",
  });
  await recordActualDownloadEvent(pool, {
    userId: 7,
    imageId: 12,
    subscriptionId: 44,
  });

  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /INSERT INTO actual_download_events/);
  assert.match(calls[0].sql, /country,\s*state,\s*city/);
  assert.doesNotMatch(calls[0].sql, /ON CONFLICT/);
  assert.match(calls[0].sql, /COALESCE\(\$3, entitlement\.order_id\)/);
  assert.match(calls[0].sql, /LEFT JOIN LATERAL/);
  assert.deepEqual(calls[0].values, [7, 12, 31, null, "India", "Punjab", "Patiala"]);
  assert.deepEqual(calls[1].values, [7, 12, null, 44, null, null, null]);
});
