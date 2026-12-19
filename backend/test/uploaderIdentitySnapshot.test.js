const test = require('node:test');
const assert = require('node:assert/strict');

const { snapshotUploaderIdentity } = require('../services/uploaderIdentitySnapshot');

test('snapshots the uploader name and role onto their assets before account deletion', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (/SELECT full_name, username, role FROM users/.test(sql)) {
        return { rows: [{ full_name: 'Maya Kapoor', username: 'maya', role: 'contributor' }] };
      }
      return { rowCount: 2 };
    }
  };

  await snapshotUploaderIdentity(client, 42);

  assert.deepEqual(queries[1].values, [42, 'Maya Kapoor', 'contributor']);
  assert.match(queries[1].sql, /UPDATE images/);
  assert.match(queries[1].sql, /uploaded_by = \$1/);
});

test('falls back to the username when the account has no display name', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (/SELECT full_name, username, role FROM users/.test(sql)) {
        return { rows: [{ full_name: '  ', username: 'maya', role: 'contributor' }] };
      }
      return { rowCount: 1 };
    }
  };

  await snapshotUploaderIdentity(client, 42);

  assert.deepEqual(queries[1].values, [42, 'maya', 'contributor']);
});

test('does not write an identity snapshot for a missing account', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      return { rows: [] };
    }
  };

  await snapshotUploaderIdentity(client, 42);

  assert.equal(queries.length, 1);
});
