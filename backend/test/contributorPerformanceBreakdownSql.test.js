const assert = require("node:assert/strict");
const test = require("node:test");
const pool = require("../db");
const { buildContributorPerformanceBreakdownSql } = require("../services/contributorPerformanceBreakdownSql");

test("ranks contributors by minimum orders and excludes zero-order contributors", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE users (
        id INTEGER PRIMARY KEY,
        username TEXT,
        role TEXT
      )
    `);
    await client.query(`
      CREATE TEMP TABLE images (
        id INTEGER PRIMARY KEY,
        uploaded_by INTEGER,
        uploaded_by_name TEXT,
        created_at TIMESTAMP
      )
    `);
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
        contributor_id INTEGER
      )
    `);
    await client.query(`
      INSERT INTO users (id, username, role) VALUES
        (1, 'ten_uploads', 'contributor'),
        (2, 'two_uploads', 'contributor'),
        (3, 'zero_orders', 'contributor')
    `);
    await client.query(`
      INSERT INTO images (id, uploaded_by, uploaded_by_name, created_at)
      SELECT id, uploaded_by, NULL, TIMESTAMP '2026-11-10'
      FROM (
        SELECT generate_series(101, 110) AS id, 1 AS uploaded_by
        UNION ALL
        SELECT generate_series(201, 202), 2
        UNION ALL
        SELECT generate_series(301, 305), 3
      ) source
    `);
    await client.query(`
      INSERT INTO orders (id, order_status, created_at) VALUES
        (1, 'completed', '2026-11-10'),
        (2, 'paid', '2026-11-11'),
        (3, 'completed', '2026-11-12')
    `);
    await client.query(`
      INSERT INTO order_items (id, order_id, asset_id, contributor_id) VALUES
        (1, 1, 101, 1),
        (2, 2, 102, 1),
        (3, 3, 201, 2)
    `);

    const result = await client.query(buildContributorPerformanceBreakdownSql({
      uploadDateClause: "i.created_at >= DATE '2026-11-01'",
      orderFilterSql: "WHERE o.created_at >= DATE '2026-11-01'"
    }));

    assert.deepEqual(result.rows.map((row) => ({
      name: row.name,
      uploads: Number(row.uploads),
      orders: Number(row.orders)
    })), [
      { name: "two_uploads", uploads: 2, orders: 1 },
      { name: "ten_uploads", uploads: 10, orders: 2 }
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
