const crypto = require("node:crypto");
const express = require("express");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_OTP_ATTEMPTS = 5;
const OTP_RESEND_DELAY_SECONDS = 60;

const normalizeEmail = (value) => String(value || "").trim().toLowerCase();
const hashValue = (value, salt = "") =>
  crypto.createHash("sha256").update(`${salt}:${String(value)}`).digest("hex");
const safeEqual = (firstValue, secondValue) => {
  const first = Buffer.from(String(firstValue || ""));
  const second = Buffer.from(String(secondValue || ""));
  return first.length === second.length && crypto.timingSafeEqual(first, second);
};
const isValidEmail = (email) => email.length <= 254 && EMAIL_PATTERN.test(email);

function createAdminEmailSettingsRouter({ pool, verifyAdmin, sendMail, getOtpSettings }) {
  const router = express.Router();

  router.get("/", verifyAdmin, async (_req, res) => {
    try {
      const result = await pool.query("SELECT email FROM admin_email_settings WHERE id = 1");
      return res.json({ email: result.rows[0]?.email || "" });
    } catch (error) {
      console.error("Failed to load admin email setting:", error.message || error);
      return res.status(500).json({ error: "Failed to load admin email setting." });
    }
  });

  router.post("/otp/send", verifyAdmin, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Enter a valid admin email address." });
      }

      const settingsResult = await pool.query("SELECT * FROM email_settings ORDER BY id DESC LIMIT 1");
      const mailSettings = settingsResult.rows[0] || {};
      if (!mailSettings.smtp_host || !mailSettings.smtp_user || !mailSettings.sender_email) {
        return res.status(503).json({ error: "Email delivery is not configured. Please contact an administrator." });
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const otpSalt = crypto.randomBytes(16).toString("hex");
      const otpHash = hashValue(otpCode, otpSalt);
      const configuredMinutes = Number(getOtpSettings()?.valid_minutes || 10);
      const validMinutes = Math.min(60, Math.max(1, Number.isFinite(configuredMinutes) ? configuredMinutes : 10));
      const challengeResult = await pool.query(
        `INSERT INTO admin_email_otp_verifications
           (id, email, otp_salt, otp_hash, expires_at, attempts, verification_token_hash, verified_at, created_at)
         VALUES (1, $1, $2, $3, NOW() + ($4 * INTERVAL '1 minute'), 0, NULL, NULL, NOW())
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           otp_salt = EXCLUDED.otp_salt,
           otp_hash = EXCLUDED.otp_hash,
           expires_at = EXCLUDED.expires_at,
           attempts = 0,
           verification_token_hash = NULL,
           verified_at = NULL,
           created_at = NOW()
         WHERE admin_email_otp_verifications.created_at <= NOW() - ($5 * INTERVAL '1 second')
         RETURNING id`,
        [email, otpSalt, otpHash, validMinutes, OTP_RESEND_DELAY_SECONDS]
      );
      if (!challengeResult.rows[0]) {
        const cooldownResult = await pool.query(
          `SELECT GREATEST(
             1,
             CEIL(EXTRACT(EPOCH FROM (created_at + ($1 * INTERVAL '1 second') - NOW())))::INTEGER
           ) AS resend_after_seconds
           FROM admin_email_otp_verifications
           WHERE id = 1`,
          [OTP_RESEND_DELAY_SECONDS]
        );
        return res.status(429).json({
          error: "A verification code was sent recently. Please wait before requesting another.",
          resend_after_seconds: cooldownResult.rows[0]?.resend_after_seconds || 1,
        });
      }

      try {
        await sendMail(mailSettings, {
          to: email,
          subject: "Verify your admin email address",
          text: `Your GFXunlimit admin email verification code is ${otpCode}. It expires in ${validMinutes} minutes.`,
          html: `<p>Your GFXunlimit admin email verification code is:</p><p style="font-size:24px;font-weight:700;letter-spacing:6px">${otpCode}</p><p>This code expires in ${validMinutes} minutes.</p>`,
        });
      } catch (mailError) {
        await pool.query(
          "DELETE FROM admin_email_otp_verifications WHERE id = 1 AND email = $1 AND otp_hash = $2",
          [email, otpHash]
        );
        console.error("Failed to send admin email verification code:", mailError.message || mailError);
        return res.status(502).json({ error: "Unable to send the verification code. Check email settings and try again." });
      }

      return res.json({
        success: true,
        message: "Verification code sent.",
        expires_in_minutes: validMinutes,
        resend_after_seconds: OTP_RESEND_DELAY_SECONDS,
      });
    } catch (error) {
      console.error("Failed to create admin email verification code:", error.message || error);
      return res.status(500).json({ error: "Unable to send the verification code." });
    }
  });

  router.post("/otp/verify", verifyAdmin, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const code = String(req.body?.code || "").trim();
      if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "Enter the email address and its six-digit verification code." });
      }

      const challengeResult = await pool.query(
        `SELECT email, otp_salt, otp_hash, expires_at, attempts
         FROM admin_email_otp_verifications
         WHERE id = 1 AND email = $1 AND expires_at > NOW() AND verified_at IS NULL`,
        [email]
      );
      const challenge = challengeResult.rows[0];
      if (!challenge) {
        return res.status(400).json({ error: "That code is missing or expired. Request a new code." });
      }
      if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({ error: "Too many incorrect attempts. Request a new code." });
      }
      if (!safeEqual(hashValue(code, challenge.otp_salt), challenge.otp_hash)) {
        const attemptResult = await pool.query(
          `UPDATE admin_email_otp_verifications
           SET attempts = attempts + 1
           WHERE id = 1 AND email = $1 AND attempts < $2 AND expires_at > NOW() AND verified_at IS NULL
           RETURNING attempts`,
          [email, MAX_OTP_ATTEMPTS]
        );
        if (!attemptResult.rows[0]) {
          return res.status(429).json({ error: "Too many incorrect attempts. Request a new code." });
        }
        return res.status(400).json({ error: "The verification code is incorrect." });
      }

      const verificationToken = crypto.randomBytes(32).toString("hex");
      const verifiedResult = await pool.query(
        `UPDATE admin_email_otp_verifications
         SET verified_at = NOW(), verification_token_hash = $1
         WHERE id = 1 AND email = $2 AND otp_hash = $3
           AND expires_at > NOW() AND verified_at IS NULL AND attempts < $4
         RETURNING id`,
        [hashValue(verificationToken), email, challenge.otp_hash, MAX_OTP_ATTEMPTS]
      );
      if (!verifiedResult.rows[0]) {
        return res.status(400).json({ error: "That code is no longer valid. Request a new code." });
      }

      return res.json({ success: true, verification_token: verificationToken });
    } catch (error) {
      console.error("Failed to verify admin email address:", error.message || error);
      return res.status(500).json({ error: "Unable to verify the email address." });
    }
  });

  router.put("/", verifyAdmin, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const verificationToken = String(req.body?.verification_token || "");
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Enter a valid admin email address." });
      }
      if (!/^[a-f0-9]{64}$/i.test(verificationToken)) {
        return res.status(403).json({ error: "Verify this email address before saving it." });
      }

      const result = await pool.query(
        `WITH verified_challenge AS (
           DELETE FROM admin_email_otp_verifications
           WHERE id = 1 AND email = $1 AND verification_token_hash = $2
             AND verified_at IS NOT NULL AND expires_at > NOW()
           RETURNING email
         )
         INSERT INTO admin_email_settings (id, email, updated_at)
         SELECT 1, email, NOW() FROM verified_challenge
         ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, updated_at = NOW()
         RETURNING email`,
        [email, hashValue(verificationToken)]
      );
      if (!result.rows[0]) {
        return res.status(403).json({ error: "Email verification expired. Verify the address again." });
      }
      return res.json({ email: result.rows[0].email });
    } catch (error) {
      console.error("Failed to save admin email setting:", error.message || error);
      return res.status(500).json({ error: "Failed to save admin email setting." });
    }
  });

  return router;
}

module.exports = {
  createAdminEmailSettingsRouter,
};
