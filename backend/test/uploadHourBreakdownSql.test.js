const assert = require("node:assert/strict");
const test = require("node:test");
const pool = require("../db");
const { buildUploadHourBreakdownSql } = require("../services/uploadHourBreakdownSql");

test("groups contributor uploads into one-hour intervals in Asia/Kolkata", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE users (
        id INTEGER PRIMARY KEY,
        role TEXT
      )
    `);
    await client.query(`
      CREATE TEMP TABLE images (
        id INTEGER PRIMARY KEY,
        uploaded_by INTEGER,
        created_at TIMESTAMPTZ
      )
    `);
    await client.query(`
      INSERT INTO users (id, role) VALUES
        (1, 'contributor'),
        (2, 'customer')
    `);
    await client.query(`
      INSERT INTO images (id, uploaded_by, created_at) VALUES
        (1, 1, TIMESTAMPTZ '2026-11-10 04:30:00+00'),
        (2, 1, TIMESTAMPTZ '2026-11-10 04:45:00+00'),
        (3, 1, TIMESTAMPTZ '2026-11-10 05:30:00+00'),
        (4, 2, TIMESTAMPTZ '2026-11-10 04:35:00+00')
    `);

    const result = await client.query(buildUploadHourBreakdownSql(
      "i.created_at >= TIMESTAMPTZ '2026-11-01 00:00:00+00'"
    ));

    assert.deepEqual(result.rows.map((row) => ({
      hour: Number(row.hour),
      value: Number(row.value)
    })), [
      { hour: 10, value: 2 },
      { hour: 11, value: 1 }
    ]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});
