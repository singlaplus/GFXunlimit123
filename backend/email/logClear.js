const initializedPools = new WeakSet();

async function ensureEmailLogClearJobSchema(poolRef) {
  if (initializedPools.has(poolRef)) return;
  await poolRef.query(`
    CREATE TABLE IF NOT EXISTS email_log_clear_jobs (
      id UUID PRIMARY KEY,
      snapshot_ids INTEGER[] NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'sending', 'scheduled', 'cancelled', 'completed', 'expired')),
      recipient_email TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ,
      scheduled_at TIMESTAMPTZ,
      run_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      cancelled_at TIMESTAMPTZ,
      last_error TEXT
    )
  `);
  await poolRef.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS email_log_clear_jobs_single_active
    ON email_log_clear_jobs ((TRUE))
    WHERE status IN ('draft', 'sending', 'scheduled')
  `);
  initializedPools.add(poolRef);
}

const formatIndiaDateTime = (value) => {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata'
  }).format(new Date(value));
};

const csvCell = (value) => {
  const text = String(value ?? '').replace(/^[\t\r ]*(?=[=+\-@])/, "'");
  return `"${text.replace(/"/g, '""')}"`;
};

function getEmailLogExportFilename(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata'
  }).formatToParts(now);
  const dateParts = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${dateParts.year}-${dateParts.month}-${dateParts.day} - email all logs till now.csv`;
}

function buildEmailLogsCsv(logs, defaultSenderEmail) {
  const headers = [
    'Sr. No.', 'From Email', 'Recipient Email', 'Event', 'Template', 'Subject',
    'Status', 'Queued', 'Sent', 'Failed', 'Retries', 'Error', 'Related'
  ];
  const rows = logs.map((log, index) => {
    const status = String(log.status || 'UNKNOWN').toUpperCase();
    const related = [
      log.related_user_id && `User #${log.related_user_id}`,
      log.related_order_id && `Order #${log.related_order_id}`,
      log.related_asset_id && `Asset #${log.related_asset_id}`
    ].filter(Boolean).join(' · ') || '—';
    const failedAt = log.failed_at || (status === 'FAILED' ? log.created_at : null);
    return [
      index + 1,
      log.sender_email || defaultSenderEmail || '—',
      log.recipient || '—',
      log.event || 'email',
      log.template_id ?? '—',
      log.subject || '—',
      status,
      formatIndiaDateTime(log.queued_at || log.created_at),
      formatIndiaDateTime(log.sent_at || log.delivered_at),
      formatIndiaDateTime(failedAt),
      log.retry_count ?? log.retries ?? 0,
      log.error_message || '—',
      related
    ];
  });
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

async function processDueEmailLogClearJobs({ poolRef = require('../db'), now = new Date() } = {}) {
  await ensureEmailLogClearJobSchema(poolRef);
  const client = await poolRef.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const dueResult = await client.query(
      `SELECT id, snapshot_ids
       FROM email_log_clear_jobs
       WHERE status = 'scheduled' AND run_at <= $1
       ORDER BY run_at, created_at
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [now]
    );
    const job = dueResult.rows[0];
    if (!job) {
      await client.query('COMMIT');
      transactionOpen = false;
      return { completed: false, deletedCount: 0 };
    }

    const deleteResult = await client.query(
      'DELETE FROM email_logs WHERE id = ANY($1::integer[])',
      [job.snapshot_ids || []]
    );
    await client.query(
      `UPDATE email_log_clear_jobs
       SET status = 'completed', completed_at = $2
       WHERE id = $1 AND status = 'scheduled'`,
      [job.id, now]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return { completed: true, deletedCount: deleteResult.rowCount || 0 };
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  buildEmailLogsCsv,
  ensureEmailLogClearJobSchema,
  getEmailLogExportFilename,
  processDueEmailLogClearJobs
};
