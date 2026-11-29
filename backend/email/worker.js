const { Worker } = require('bullmq');
const IORedis = require('ioredis');
const pool = require('../db');
const { sendMail, getSenderEmail, renderTemplate } = require('./mailer');
const { injectTrackingIntoHtml } = require('./newsletterTracking');

function createEmailProcessor({
  db = pool,
  deliverEmail = sendMail,
  renderEmailTemplate = renderTemplate,
  injectTracking = injectTrackingIntoHtml
} = {}) {
  return async (job) => {
    const {
      to,
      subject,
      templateBody,
      templateData,
      settings,
      campaignId,
      recipient,
      source,
      event,
      attachments
    } = job.data || {};

    await db.query("UPDATE email_queue SET status='processing', attempts=attempts + 1 WHERE job_id = $1", [job.id]);
    let emailSettings = settings || {};
    try {
      if (!settings) {
        emailSettings = (await db.query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1')).rows[0] || {};
      }
      const html = templateBody
        ? renderEmailTemplate(templateBody, templateData)
        : (templateData && templateData.html) || '';
      const trackedHtml = injectTracking(html, campaignId || 0, recipient || to, process.env.APP_URL || 'http://localhost:5000');
      await deliverEmail(emailSettings, {
        to: to || recipient,
        subject: subject || '',
        html: trackedHtml,
        text: templateData && templateData.text,
        attachments: attachments || []
      });
      await db.query(
        `INSERT INTO email_logs(email_id, recipient, event, template_id, subject, body, status, queued_at, sent_at, delivered_at, retry_count, sender_email, created_at)
         VALUES($1,$2,$3,$4,$5,$6,'sent',now(),now(),now(),$7,$8,now())`,
        [String(job.id), to || recipient || '', source || event || 'email', job.data.templateId || null, subject || '', trackedHtml || '', job.attemptsMade || 0, getSenderEmail(emailSettings)]
      );
      await db.query("UPDATE email_queue SET status='sent', sent_at=now(), error_message=NULL WHERE job_id = $1", [job.id]);

      if (recipient) {
        await db.query(
          `INSERT INTO newsletter_tracking(campaign_id, recipient, status, created_at)
           VALUES($1, $2, 'delivered', now())
           ON CONFLICT (campaign_id, recipient)
           DO UPDATE SET status = 'delivered', created_at = LEAST(newsletter_tracking.created_at, now())`,
          [campaignId || 0, recipient]
        );
      }

      return true;
    } catch (err) {
      console.error('Email job failed', err);
      const retrying = Boolean(job.opts?.attempts && (job.attemptsMade + 1) < job.opts.attempts);
      await db.query(
        `INSERT INTO email_logs(email_id, recipient, event, template_id, subject, body, status, queued_at, failed_at, retry_count, error_message, sender_email, created_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,now(),now(),$8,$9,$10,now())`,
        [String(job.id), to || recipient || '', source || event || 'email', job.data.templateId || null, subject || '', templateBody || '', retrying ? 'retrying' : 'failed', job.attemptsMade || 0, err.message, getSenderEmail(emailSettings)]
      );
      await db.query(
        "UPDATE email_queue SET status=$1, failed_at=CASE WHEN $1='failed' THEN now() ELSE failed_at END, retry_count=retry_count + 1, error_message=$2 WHERE job_id = $3",
        [retrying ? 'retrying' : 'failed', err.message, job.id]
      );
      throw err;
    }
  };
}

function startEmailWorker(configuredConnectionString = process.env.REDIS_URL || process.env.REDIS) {
  if (!configuredConnectionString) {
    console.warn('No REDIS_URL configured — email queue worker disabled.');
    return null;
  }

  const connection = new IORedis(configuredConnectionString);
  const worker = new Worker('emails', createEmailProcessor(), { connection });
  worker.on('failed', (job, err) => {
    console.error('Job failed', job?.id, err.message || err);
  });
  worker.on('error', (err) => {
    console.error('Email queue worker error', err.message || err);
  });
  return worker;
}

if (require.main === module) startEmailWorker();

module.exports = { createEmailProcessor, startEmailWorker };
