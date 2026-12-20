const assert = require("node:assert/strict");
const test = require("node:test");
const pool = require("../db");
const { buildAssetOrderDownloadBreakdownSql } = require("../services/assetOrderDownloadBreakdownSql");

test("breaks down asset orders and downloads for current and previous date ranges", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE orders (
        id INTEGER PRIMARY KEY,
        order_status TEXT,
        created_at TIMESTAMP
      )
    `);
    await client.query(`
      CREATE TEMP TABLE order_items (
        id INTEGER PRIMARY KEY,
        order_id INTEGER,
        asset_id INTEGER,
        quantity INTEGER
      )
    `);
    await client.query(`
      CREATE TEMP TABLE images (
        id INTEGER PRIMARY KEY,
        title TEXT,
        type TEXT
      )
    `);
    await client.query(`
      CREATE TEMP TABLE downloads (
        id INTEGER PRIMARY KEY,
        image_id INTEGER,
        order_id INTEGER,
        downloaded_at TIMESTAMP
      )
    `);
    await client.query(`
      INSERT INTO orders (id, order_status, created_at) VALUES
        (1, 'completed', '2026-11-10'),
        (2, 'paid', '2026-11-11'),
        (3, 'completed', '2026-10-10'),
        (4, 'pending', '2026-11-12'),
        (5, 'completed', '2026-11-13')
    `);
    await client.query(`
      INSERT INTO order_items (id, order_id, asset_id, quantity) VALUES
        (1, 1, 101, 2),
        (2, 1, 101, 1),
        (3, 2, 101, 2),
        (4, 3, 102, 1),
        (5, 4, 103, 1),
        (6, 5, 104, 1)
    `);
    await client.query(`
      INSERT INTO images (id, title, type) VALUES
        (101, 'Test 1', 'Commercial'),
        (102, 'Test 2', 'Editorial'),
        (103, 'Pending asset', NULL)
    `);
    await client.query(`
      INSERT INTO downloads (id, image_id, order_id, downloaded_at) VALUES
        (1, 101, NULL, '2026-11-10'),
        (2, 101, NULL, '2026-11-11'),
        (3, 101, NULL, '2026-11-12'),
        (4, 102, NULL, '2026-10-10')
    `);

    const current = await client.query(buildAssetOrderDownloadBreakdownSql({
      orderFilterSql: "WHERE o.created_at >= DATE '2026-11-01'",
      downloadFilterSql: "WHERE d.downloaded_at >= DATE '2026-11-01'"
    }));
    const previous = await client.query(buildAssetOrderDownloadBreakdownSql({
      orderFilterSql: "WHERE o.created_at >= DATE '2026-10-01' AND o.created_at < DATE '2026-11-01'",
      downloadFilterSql: "WHERE d.downloaded_at >= DATE '2026-10-01' AND d.downloaded_at < DATE '2026-11-01'"
    }));

    const currentById = new Map(current.rows.map((row) => [row.asset_id, row]));
    const previousById = new Map(previous.rows.map((row) => [row.asset_id, row]));
    assert.equal(currentById.get("101").name, "Test 1");
    assert.equal(Number(currentById.get("101").orders), 2);
    assert.equal(Number(currentById.get("101").downloads), 3);
    assert.equal(currentById.get("101").type, "Commercial");
    assert.equal(currentById.has("102"), false);
    assert.equal(Number(previousById.get("102").orders), 1);
    assert.equal(Number(previousById.get("102").downloads), 1);
    assert.equal(previousById.get("102").type, "Editorial");
    assert.equal(previousById.has("101"), false);
    assert.equal(currentById.has("103"), false);
    assert.equal(currentById.get("104").name, "Former asset #104");
    assert.equal(currentById.get("104").type, "Unclassified");
    assert.equal(Number(currentById.get("104").orders), 1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
