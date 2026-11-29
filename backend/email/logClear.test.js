const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildEmailLogsCsv,
  getEmailLogExportFilename,
  processDueEmailLogClearJobs
} = require('./logClear');

test('names log exports using the current India date', () => {
  assert.equal(
    getEmailLogExportFilename(new Date('2026-11-29T19:00:00.000Z')),
    '2026-11-30 - email all logs till now.csv'
  );
});

test('builds a quoted CSV with sender, log details, and formula protection', () => {
  const csv = buildEmailLogsCsv([{
    sender_email: 'mailer@example.com',
    recipient: 'user@example.com',
    subject: '=SUM(A1:A2)',
    status: 'failed',
    created_at: '2026-11-29T10:00:00.000Z',
    retry_count: 2,
    error_message: 'SMTP "unavailable"',
    related_user_id: 7
  }], 'fallback@example.com');

  assert.match(csv, /"Sr\. No\.".*"From Email".*"Recipient Email"/);
  assert.match(csv, /"mailer@example\.com"/);
  assert.match(csv, /"'\=SUM\(A1:A2\)"/);
  assert.match(csv, /"SMTP ""unavailable"""/);
  assert.match(csv, /"User #7"/);
});

test('deletes only the saved snapshot IDs and completes the due job atomically', async () => {
  const calls = [];
  const now = new Date('2026-11-29T12:00:00.000Z');
  const client = {
    async query(text, params) {
      calls.push({ text, params });
      if (text.includes('SELECT id, snapshot_ids')) {
        return { rows: [{ id: 'snapshot-1', snapshot_ids: [2, 5, 9] }] };
      }
      if (text.includes('DELETE FROM email_logs')) return { rowCount: 3 };
      return { rows: [] };
    },
    release() {
      calls.push({ text: 'RELEASE' });
    }
  };
  const result = await processDueEmailLogClearJobs({
    poolRef: {
      query: async () => ({ rows: [] }),
      connect: async () => client
    },
    now
  });

  assert.deepEqual(result, { completed: true, deletedCount: 3 });
  const deletion = calls.find(({ text }) => text.includes('DELETE FROM email_logs'));
  assert.deepEqual(deletion.params, [[2, 5, 9]]);
  assert.match(deletion.text, /id = ANY\(\$1::integer\[\]\)/);
  assert.equal(calls.some(({ text }) => text === 'COMMIT'), true);
  assert.equal(calls.at(-1).text, 'RELEASE');
});

test('leaves logs untouched when no clear job is due', async () => {
  const calls = [];
  const client = {
    async query(text) {
      calls.push(text);
      if (text.includes('SELECT id, snapshot_ids')) return { rows: [] };
      return { rows: [] };
    },
    release() {}
  };

  const result = await processDueEmailLogClearJobs({
    poolRef: {
      query: async () => ({ rows: [] }),
      connect: async () => client
    },
    now: new Date('2026-11-29T12:00:00.000Z')
  });

  assert.deepEqual(result, { completed: false, deletedCount: 0 });
  assert.equal(calls.some((text) => text.includes('DELETE FROM email_logs')), false);
});
