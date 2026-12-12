const assert = require("node:assert/strict");
const test = require("node:test");
const pool = require("../db");
const { buildAllocatedOrderItemRevenueCte } = require("../services/allocatedOrderItemRevenueSql");

test("allocates each order total across category, contributor, asset, and license groups", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE orders (
        id INTEGER PRIMARY KEY,
        total_amount NUMERIC,
        currency TEXT,
        order_status TEXT
      )
    `);
    await client.query(`
      CREATE TEMP TABLE order_items (
        id INTEGER PRIMARY KEY,
        order_id INTEGER,
        asset_id INTEGER,
        category TEXT,
        contributor_username TEXT,
        title TEXT,
        license TEXT,
        total_price NUMERIC
      )
    `);
    await client.query(`
      CREATE TEMP TABLE images (
        id INTEGER PRIMARY KEY,
        collection TEXT
      )
    `);
    await client.query(`
      INSERT INTO orders (id, total_amount, currency, order_status) VALUES
        (1, 100, 'INR', 'completed'),
        (2, 120, 'INR', 'paid'),
        (3, 30, 'INR', 'completed'),
        (4, 9, 'USD', 'completed'),
        (5, 10, 'EUR', 'completed'),
        (6, 500, 'INR', 'pending')
    `);
    await client.query(`
      INSERT INTO order_items
        (id, order_id, asset_id, category, contributor_username, title, license, total_price) VALUES
        (1, 1, 101, 'Photo', 'alice', 'Asset A', 'Standard', 60),
        (2, 1, 102, 'Vector', 'bob', 'Asset B', 'Extended', 40),
        (3, 2, 103, 'Photo', 'alice', 'Asset C', 'Standard', 70),
        (4, 2, 104, 'Vector', 'bob', 'Asset D', 'Extended', 30),
        (5, 4, 105, 'Free A', 'alice', 'Free Asset A', 'Standard', 0),
        (6, 4, 106, 'Free B', 'bob', 'Free Asset B', 'Extended', 0),
        (7, 5, 107, 'Other', 'alice', 'Asset E', 'Standard', 1),
        (8, 5, 108, 'Other', 'bob', 'Asset F', 'Extended', 1),
        (9, 5, 109, 'Other', 'carol', 'Asset G', 'Standard', 1),
        (10, 6, 110, 'Pending', 'alice', 'Pending Asset', 'Standard', 500)
    `);
    await client.query(`
      INSERT INTO images (id, collection) VALUES
        (101, 'Photos'),
        (102, 'Photos'),
        (103, 'Photos'),
        (104, 'Vectors'),
        (105, 'Photos'),
        (106, 'Vectors'),
        (107, 'Other'),
        (108, 'Other'),
        (109, 'Other'),
        (110, 'Pending')
    `);

    const result = await client.query(`
      ${buildAllocatedOrderItemRevenueCte()}
      SELECT dimension, name, currency, SUM(revenue)::numeric AS revenue
      FROM (
        SELECT 'category' AS dimension, COALESCE(category, 'Uncategorized') AS name, currency, revenue
        FROM allocated_order_items
        UNION ALL
        SELECT 'contributor', COALESCE(NULLIF(BTRIM(contributor_username), ''), 'Unknown'), currency, revenue
        FROM allocated_order_items
        UNION ALL
        SELECT 'asset', COALESCE(NULLIF(BTRIM(title), ''), 'Untitled'), currency, revenue
        FROM allocated_order_items
        UNION ALL
        SELECT 'license', COALESCE(NULLIF(BTRIM(license), ''), 'Unknown'), currency, revenue
        FROM allocated_order_items
      ) breakdowns
      GROUP BY dimension, name, currency
      ORDER BY dimension, name, currency
    `);
    const totals = new Map();
    for (const row of result.rows) {
      const key = `${row.dimension}:${row.currency}`;
      totals.set(key, (totals.get(key) || 0) + Number(row.revenue));
    }

    for (const dimension of ["category", "contributor", "asset", "license"]) {
      assert.equal(totals.get(`${dimension}:INR`), 250);
      assert.equal(totals.get(`${dimension}:USD`), 9);
      assert.equal(totals.get(`${dimension}:EUR`), 10);
    }

    const categoryRevenue = new Map(
      result.rows
        .filter(({ dimension }) => dimension === "category")
        .map(({ name, currency, revenue }) => [`${name}:${currency}`, Number(revenue)])
    );
    assert.equal(categoryRevenue.get("Photo:INR"), 144);
    assert.equal(categoryRevenue.get("Vector:INR"), 76);
    assert.equal(categoryRevenue.get("Uncategorized:INR"), 30);
    assert.equal(categoryRevenue.get("Free A:USD"), 4.5);
    assert.equal(categoryRevenue.get("Free B:USD"), 4.5);
    assert.equal(categoryRevenue.get("Other:EUR"), 10);

    const collectionResult = await client.query(`
      ${buildAllocatedOrderItemRevenueCte()}
      SELECT COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned') AS collection,
        ai.currency,
        SUM(ai.revenue)::numeric AS revenue,
        COUNT(DISTINCT ai.order_id)::int AS orders
      FROM allocated_order_items ai
      LEFT JOIN images i ON i.id = ai.asset_id
      GROUP BY COALESCE(NULLIF(BTRIM(i.collection), ''), 'Other / Unassigned'), ai.currency
      HAVING SUM(ai.revenue) > 0
    `);
    const photosInr = collectionResult.rows.find((row) => row.collection === "Photos" && row.currency === "INR");
    assert.equal(Number(photosInr.revenue), 184);
    assert.equal(photosInr.orders, 2);

    const filteredResult = await client.query(`
      ${buildAllocatedOrderItemRevenueCte("WHERE o.currency = 'INR'")}
      SELECT currency, SUM(revenue)::numeric AS revenue
      FROM allocated_order_items
      GROUP BY currency
    `);
    assert.equal(filteredResult.rows.length, 1);
    assert.equal(filteredResult.rows[0].currency, "INR");
    assert.equal(Number(filteredResult.rows[0].revenue), 250);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
