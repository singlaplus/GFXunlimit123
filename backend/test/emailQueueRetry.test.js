const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
const originalSetInterval = global.setInterval;
const isolatedPool = { query: async () => ({ rows: [], rowCount: 0 }) };
global.setInterval = () => ({ unref() {} });
Module._load = function loadQueueDependencies(request, parent, isMain) {
  const parentPath = parent?.filename.replace(/\\/g, '/');
  if (request === '../db' && (parentPath?.endsWith('/email/queue.js') || parentPath?.endsWith('/email/worker.js'))) {
    return isolatedPool;
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { retryEmailQueueItem } = require('../email/queue');
const { createEmailProcessor } = require('../email/worker');
Module._load = originalLoad;
global.setInterval = originalSetInterval;

test('retries an orphaned database queue item in place with a complete payload', async () => {
  const queries = [];
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      return { rowCount: 1, rows: [{ id: 6 }] };
    }
  };

  const result = await retryEmailQueueItem({
    id: 6,
    status: 'retrying',
    payload: {},
    recipient: 'retry@example.com',
    subject: 'Retry subject',
    event: 'newsletter'
  }, { db, queue: null });

  assert.deepEqual(result, { jobId: null, status: 'QUEUED' });
  assert.match(queries[0].sql, /SET payload = \$1::jsonb, status = 'queued'/);
  assert.deepEqual(JSON.parse(queries[0].params[0]), {
    to: 'retry@example.com',
    subject: 'Retry subject',
    event: 'newsletter'
  });
  assert.equal(queries[0].params[3], 6);
});

test('loads email settings from the database before processing a retry without embedded settings', async () => {
  const queries = [];
  const deliveryCalls = [];
  const settings = { sender_email: 'admin@example.com' };
  const db = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT * FROM email_settings')) {
        return { rows: [settings] };
      }
      return { rows: [], rowCount: 1 };
    }
  };

  const processJob = createEmailProcessor({
    db,
    deliverEmail: async (resolvedSettings, message) => deliveryCalls.push({ settings: resolvedSettings, message }),
    renderEmailTemplate: () => '<p>Retry body</p>',
    injectTracking: (html) => html
  });

  await processJob({
    id: 'retry-job-6',
    data: {
      to: 'retry@example.com',
      subject: 'Retry subject',
      templateBody: '<p>{{name}}</p>',
      templateData: { name: 'Recipient' }
    },
    opts: { attempts: 3 },
    attemptsMade: 0
  });

  assert.equal(queries.some(({ sql }) => sql.includes('SELECT * FROM email_settings')), true);
  assert.equal(deliveryCalls[0].settings, settings);
  assert.equal(deliveryCalls[0].message.to, 'retry@example.com');
  assert.equal(deliveryCalls[0].message.subject, 'Retry subject');
  assert.equal(deliveryCalls[0].message.html, '<p>Retry body</p>');
  const logInsert = queries.find(({ sql }) => sql.includes('INSERT INTO email_logs'));
  assert.equal(logInsert.params[7], 'admin@example.com');
});
