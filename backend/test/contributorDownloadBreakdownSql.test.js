const assert = require("node:assert/strict");
const test = require("node:test");
const pool = require("../db");
const { buildAllocatedOrderItemRevenueCte } = require("../services/allocatedOrderItemRevenueSql");
const {
  buildContributorDisplayNameSql,
  buildContributorOrderTotalsCte
} = require("../services/contributorDownloadBreakdownSql");

test("uses saved contributor names and counts ordered asset quantities independently of downloads", async () => {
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
        contributor_id INTEGER,
        contributor_username TEXT,
        quantity INTEGER,
        category TEXT,
        title TEXT,
        license TEXT,
        total_price NUMERIC
      )
    `);
    await client.query(`
      CREATE TEMP TABLE images (
        id INTEGER PRIMARY KEY,
        uploaded_by INTEGER,
        uploaded_by_name TEXT
      )
    `);
    await client.query(`
      CREATE TEMP TABLE users (
        id INTEGER PRIMARY KEY,
        username TEXT,
        full_name TEXT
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
      INSERT INTO orders (id, total_amount, currency, order_status) VALUES
        (1, 100, 'INR', 'completed'),
        (2, 100, 'INR', 'paid'),
        (3, 100, 'INR', 'completed')
    `);
    await client.query(`
      INSERT INTO users (id, username, full_name) VALUES (1, 'alice', 'Alice North')
    `);
    await client.query(`
      INSERT INTO images (id, uploaded_by, uploaded_by_name) VALUES
        (101, 1, NULL),
        (102, 2, 'Name Two Saved')
    `);
    await client.query(`
      INSERT INTO order_items
        (id, order_id, asset_id, contributor_id, contributor_username, quantity, category, title, license, total_price)
      VALUES
        (1, 1, 101, 1, 'alice', 2, 'Photos', 'Asset A', 'Standard', 50),
        (2, 2, 101, 1, 'alice', 3, 'Photos', 'Asset A', 'Standard', 50),
        (3, 3, 102, 2, 'former-two', 4, 'Photos', 'Asset B', 'Standard', 100)
    `);
    await client.query(`
      INSERT INTO downloads (id, image_id, order_id, downloaded_at) VALUES
        (1, 101, NULL, NOW()),
        (2, 101, NULL, NOW()),
        (3, 101, NULL, NOW()),
        (4, 102, NULL, NOW()),
        (5, 102, NULL, NOW())
    `);

    const nameSql = buildContributorDisplayNameSql("order_identity");
    const result = await client.query(`
      ${buildAllocatedOrderItemRevenueCte()}
      ${buildContributorOrderTotalsCte(buildContributorDisplayNameSql("oi"))}
      SELECT ${nameSql} AS name,
        COUNT(*)::int AS value,
        COALESCE(MAX(contributor_order_totals.orders), 0)::int AS orders
      FROM downloads d
      LEFT JOIN images i ON i.id = d.image_id
      LEFT JOIN users contributor ON contributor.id = i.uploaded_by
      LEFT JOIN LATERAL (
        SELECT oi.contributor_username
        FROM order_items oi
        WHERE oi.asset_id = i.id
          AND NULLIF(BTRIM(oi.contributor_username), '') IS NOT NULL
        ORDER BY oi.id DESC
        LIMIT 1
      ) order_identity ON TRUE
      LEFT JOIN contributor_order_totals
        ON contributor_order_totals.name = ${nameSql}
      LEFT JOIN orders o ON o.id = d.order_id
      GROUP BY ${nameSql}
      ORDER BY value DESC, name ASC
    `);
    const contributors = new Map(result.rows.map((row) => [row.name, row]));

    assert.equal(Number(contributors.get("Alice North").value), 3);
    assert.equal(Number(contributors.get("Alice North").orders), 5);
    assert.equal(Number(contributors.get("Name Two Saved").value), 2);
    assert.equal(Number(contributors.get("Name Two Saved").orders), 4);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
