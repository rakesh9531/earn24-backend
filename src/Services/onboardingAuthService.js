const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../../db');
const smsService = require('../utils/smsHelper');
const emailService = require('./emailService');

let schemaPromise = null;

const normalizePhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits;
};

const normalizeEmail = (raw) => String(raw || '').trim().toLowerCase();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const ensureOnboardingAuthSchema = async () => {
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    try {
      await db.query(`ALTER TABLE delivery_agents ADD COLUMN email VARCHAR(191) NULL`).catch((err) => {
        if (err.errno !== 1060 && err.code !== 'ER_DUP_FIELDNAME') {
          console.warn('[OnboardingAuth] delivery_agents.email note:', err.message);
        }
      });

      const deliveryAgentColumns = [
        { col: 'dob', def: 'VARCHAR(30) NULL' },
        { col: 'current_address', def: 'TEXT NULL' },
        { col: 'alternate_phone', def: 'VARCHAR(20) NULL' },
        { col: 'personal_photo_url', def: 'VARCHAR(500) NULL' },
        { col: 'aadhaar_number', def: 'VARCHAR(20) NULL' },
        { col: 'aadhaar_doc_url', def: 'VARCHAR(500) NULL' },
        { col: 'vehicle_owner_name', def: 'VARCHAR(150) NULL' },
        { col: 'vehicle_number', def: 'VARCHAR(50) NULL' },
        { col: 'vehicle_owner_mobile', def: 'VARCHAR(20) NULL' },
        { col: 'vehicle_front_image_url', def: 'VARCHAR(500) NULL' },
        { col: 'vehicle_back_image_url', def: 'VARCHAR(500) NULL' },
        { col: 'rc_doc_url', def: 'VARCHAR(500) NULL' },
        { col: 'dl_doc_url', def: 'VARCHAR(500) NULL' },
        { col: 'approval_status', def: "ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'APPROVED'" },
        { col: 'rejection_reason', def: 'VARCHAR(500) NULL' },
      ];
      for (const item of deliveryAgentColumns) {
        await db.query(`ALTER TABLE delivery_agents ADD COLUMN \`${item.col}\` ${item.def}`).catch((err) => {
          if (err.errno !== 1060 && err.code !== 'ER_DUP_FIELDNAME') {
            console.warn(`[OnboardingAuth] delivery_agents.${item.col} note:`, err.message);
          }
        });
      }

      await db.query(`ALTER TABLE merchants ADD COLUMN tax_registration_type ENUM('GSTIN', 'ENROLMENT_ID') NULL`).catch((err) => {
        if (err.errno !== 1060 && err.code !== 'ER_DUP_FIELDNAME') {
          console.warn('[OnboardingAuth] merchants.tax_registration_type note:', err.message);
        }
      });

      await db.query(`ALTER TABLE merchants ADD COLUMN gst_enrolment_id VARCHAR(64) NULL`).catch((err) => {
        if (err.errno !== 1060 && err.code !== 'ER_DUP_FIELDNAME') {
          console.warn('[OnboardingAuth] merchants.gst_enrolment_id note:', err.message);
        }
      });

      await db.query(`
        CREATE TABLE IF NOT EXISTS admin_onboarding_otps (
          id INT AUTO_INCREMENT PRIMARY KEY,
          purpose VARCHAR(32) NOT NULL,
          phone_number VARCHAR(20) NOT NULL,
          otp_code VARCHAR(10) NOT NULL,
          verification_token VARCHAR(64) NULL,
          is_verified TINYINT(1) DEFAULT 0,
          expires_at DATETIME NOT NULL,
          verified_at DATETIME NULL,
          used_at DATETIME NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_purpose_phone (purpose, phone_number),
          INDEX idx_verification_token (verification_token)
        )
      `);

      await db.query(`
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_type VARCHAR(32) NOT NULL,
          target_id INT NOT NULL,
          email VARCHAR(191) NOT NULL,
          phone_number VARCHAR(20) NOT NULL,
          token_hash VARCHAR(64) NOT NULL UNIQUE,
          expires_at DATETIME NOT NULL,
          used_at DATETIME NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_reset_target (user_type, target_id)
        )
      `);
    } catch (err) {
      schemaPromise = null;
      throw err;
    }
  })();

  return schemaPromise;
};

// Trigger best-effort background migration on module load
ensureOnboardingAuthSchema().catch((err) => {
  console.warn('[OnboardingAuth] Schema warmup warning:', err.message);
});

const sanitizePanelOrigin = (candidateUrl, fallbackUrl) => {
  const candidates = [candidateUrl, fallbackUrl].filter(Boolean);
  for (const raw of candidates) {
    try {
      const parsed = new URL(String(raw).trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      const host = parsed.hostname.toLowerCase();
      const allowed =
        host === 'earn24.in' ||
        host.endsWith('.earn24.in') ||
        host === 'localhost' ||
        host === '127.0.0.1';
      if (allowed) {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch (_) {
      // Ignore malformed origin candidate
    }
  }
  return fallbackUrl;
};

/**
 * Validates Merchant tax identification: strictly one of GSTIN or GST Enrollment ID is mandatory.
 */
const validateTaxRegistration = (body = {}) => {
  let taxType = String(body.tax_registration_type || '').trim().toUpperCase();
  const rawGstNumber = String(body.gst_number || '').trim().toUpperCase();
  const rawEnrolmentId = String(body.gst_enrolment_id || '').trim().toUpperCase();

  if (!taxType) {
    if (rawEnrolmentId && !rawGstNumber) taxType = 'ENROLMENT_ID';
    else if (rawGstNumber && !rawEnrolmentId) taxType = 'GSTIN';
  }

  if (taxType !== 'GSTIN' && taxType !== 'ENROLMENT_ID') {
    return {
      valid: false,
      message: 'Please select GSTIN Number or GST Enrollment ID and enter the corresponding ID.',
    };
  }

  if (taxType === 'GSTIN') {
    if (!rawGstNumber) {
      return { valid: false, message: 'GSTIN Number is required when GSTIN option is selected.' };
    }
    if (!/^[0-9A-Z]{15}$/.test(rawGstNumber)) {
      return { valid: false, message: 'Please enter a valid 15-character alphanumeric GSTIN Number.' };
    }
    return { valid: true, taxType: 'GSTIN', gstNumber: rawGstNumber, gstEnrolmentId: null };
  }

  if (!rawEnrolmentId) {
    return { valid: false, message: 'GST Enrollment ID is required when GST Enrollment ID option is selected.' };
  }
  if (rawEnrolmentId.length < 5 || !/^[0-9A-Z\-/]+$/.test(rawEnrolmentId)) {
    return { valid: false, message: 'Please enter a valid GST Enrollment ID.' };
  }
  return { valid: true, taxType: 'ENROLMENT_ID', gstNumber: null, gstEnrolmentId: rawEnrolmentId };
};

const sendOnboardingOtp = async ({ purpose, phoneNumber }) => {
  await ensureOnboardingAuthSchema();
  const cleanPhone = normalizePhone(phoneNumber);
  if (!/^[0-9]{10}$/.test(cleanPhone)) {
    return { ok: false, statusCode: 400, message: 'Please provide a valid 10-digit mobile number.' };
  }

  // Prevent registering duplicates before wasting an SMS when checking uniqueness
  if (purpose === 'DELIVERY_AGENT_ONBOARD') {
    const [existing] = await db.query(
      'SELECT id FROM delivery_agents WHERE phone_number = ? LIMIT 1',
      [cleanPhone]
    );
    if (existing.length > 0) {
      return { ok: false, statusCode: 409, message: 'A delivery agent with this mobile number already exists.' };
    }
  } else if (purpose === 'MERCHANT_ONBOARD') {
    const [existing] = await db.query(
      'SELECT id FROM merchants WHERE phone_number = ? AND is_deleted = 0 LIMIT 1',
      [cleanPhone]
    );
    if (existing.length > 0) {
      return { ok: false, statusCode: 409, message: 'A merchant with this mobile number already exists.' };
    }
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  // Invalidate prior unused OTPs for this purpose & phone
  await db.query(
    'UPDATE admin_onboarding_otps SET used_at = NOW() WHERE purpose = ? AND phone_number = ? AND used_at IS NULL',
    [purpose, cleanPhone]
  );

  await db.query(
    `INSERT INTO admin_onboarding_otps (purpose, phone_number, otp_code, expires_at) VALUES (?, ?, ?, ?)`,
    [purpose, cleanPhone, otp, expiresAt]
  );

  const sent = await smsService.sendSms(cleanPhone, otp);
  if (!sent) {
    return {
      ok: false,
      statusCode: 502,
      message: 'Failed to dispatch OTP SMS. Please verify SMS provider settings and try again.',
    };
  }

  return {
    ok: true,
    statusCode: 200,
    message: `OTP sent successfully to +91 ${cleanPhone}. Valid for 10 minutes.`,
  };
};

const verifyOnboardingOtp = async ({ purpose, phoneNumber, otp }) => {
  await ensureOnboardingAuthSchema();
  const cleanPhone = normalizePhone(phoneNumber);
  const cleanOtp = String(otp || '').trim();

  if (!/^[0-9]{10}$/.test(cleanPhone) || !/^[0-9]{4,8}$/.test(cleanOtp)) {
    return { ok: false, statusCode: 400, message: 'Valid 10-digit mobile number and OTP are required.' };
  }

  const [rows] = await db.query(
    `SELECT * FROM admin_onboarding_otps
     WHERE purpose = ? AND phone_number = ? AND used_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    [purpose, cleanPhone]
  );

  if (rows.length === 0) {
    return { ok: false, statusCode: 400, message: 'No active OTP found for this mobile number. Please click Send OTP first.' };
  }

  const record = rows[0];
  if (new Date() > new Date(record.expires_at)) {
    return { ok: false, statusCode: 400, message: 'OTP has expired. Please request a new OTP.' };
  }

  if (record.otp_code !== cleanOtp) {
    return { ok: false, statusCode: 400, message: 'Invalid OTP entered. Please check and try again.' };
  }

  const verificationToken = record.verification_token || crypto.randomBytes(24).toString('hex');
  await db.query(
    `UPDATE admin_onboarding_otps
     SET is_verified = 1, verification_token = ?, verified_at = NOW()
     WHERE id = ?`,
    [verificationToken, record.id]
  );

  return {
    ok: true,
    statusCode: 200,
    message: 'Mobile number verified successfully.',
    verificationToken,
  };
};

const consumeVerifiedOnboardingOtp = async ({ purpose, phoneNumber, verificationToken, otp }) => {
  await ensureOnboardingAuthSchema();
  const cleanPhone = normalizePhone(phoneNumber);
  const cleanToken = String(verificationToken || '').trim();
  const cleanOtp = String(otp || '').trim();

  let record = null;

  if (cleanToken) {
    const [byToken] = await db.query(
      `SELECT * FROM admin_onboarding_otps
       WHERE purpose = ? AND phone_number = ? AND verification_token = ? AND is_verified = 1 AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [purpose, cleanPhone, cleanToken]
    );
    record = byToken[0] || null;
  }

  if (!record && cleanOtp) {
    const [byOtp] = await db.query(
      `SELECT * FROM admin_onboarding_otps
       WHERE purpose = ? AND phone_number = ? AND otp_code = ? AND used_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [purpose, cleanPhone, cleanOtp]
    );
    record = byOtp[0] || null;
  }

  if (!record) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Please send and verify the Mobile OTP before completing registration.',
    };
  }

  if (new Date() > new Date(record.expires_at)) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Mobile OTP has expired. Please send and verify a fresh OTP.',
    };
  }

  await db.query(
    `UPDATE admin_onboarding_otps SET is_verified = 1, used_at = NOW() WHERE id = ?`,
    [record.id]
  );

  return { ok: true };
};

const requestPasswordResetLink = async ({
  userType,
  email,
  mobileNumber,
  resetPath,
  panelUrl,
  defaultPanelUrl,
  reqOrigin,
}) => {
  await ensureOnboardingAuthSchema();

  const cleanEmail = normalizeEmail(email);
  const cleanPhone = normalizePhone(mobileNumber);

  if (!isValidEmail(cleanEmail) || !/^[0-9]{10}$/.test(cleanPhone)) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Please enter a valid Email Address and 10-digit Mobile Number.',
    };
  }

  let target = null;
  let displayName = 'User';

  if (userType === 'DELIVERY_AGENT') {
    const [rows] = await db.query(
      `SELECT id, full_name, email, phone_number, is_active
       FROM delivery_agents
       WHERE LOWER(TRIM(email)) = ? AND phone_number = ?
       LIMIT 1`,
      [cleanEmail, cleanPhone]
    );
    if (rows.length === 0) {
      return {
        ok: false,
        statusCode: 404,
        message: 'No delivery agent account matched the provided Email and Mobile Number.',
      };
    }
    if (!rows[0].is_active) {
      return {
        ok: false,
        statusCode: 403,
        message: 'Your delivery agent account is currently inactive. Please contact Admin.',
      };
    }
    target = rows[0];
    displayName = target.full_name || 'Delivery Agent';
  } else if (userType === 'MERCHANT') {
    const [rows] = await db.query(
      `SELECT id, owner_name, business_name, email, phone_number, is_active
       FROM merchants
       WHERE LOWER(TRIM(email)) = ? AND phone_number = ? AND is_deleted = 0
       LIMIT 1`,
      [cleanEmail, cleanPhone]
    );
    if (rows.length === 0) {
      return {
        ok: false,
        statusCode: 404,
        message: 'No merchant account matched the provided Email and Mobile Number.',
      };
    }
    target = rows[0];
    displayName = target.owner_name || target.business_name || 'Merchant';
  } else {
    return { ok: false, statusCode: 400, message: 'Invalid user type.' };
  }

  // Invalidate older unused tokens for this user
  await db.query(
    `UPDATE password_reset_tokens SET used_at = NOW() WHERE user_type = ? AND target_id = ? AND used_at IS NULL`,
    [userType, target.id]
  );

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await db.query(
    `INSERT INTO password_reset_tokens (user_type, target_id, email, phone_number, token_hash, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userType, target.id, cleanEmail, cleanPhone, tokenHash, expiresAt]
  );

  const baseOrigin = sanitizePanelOrigin(panelUrl || reqOrigin, defaultPanelUrl);
  const resetUrl = `${baseOrigin}${resetPath}?token=${rawToken}`;
  const portalTitle = userType === 'DELIVERY_AGENT' ? 'Earn24 Delivery Agent Panel' : 'Earn24 Merchant Portal';

  await emailService.sendEmail({
    to: cleanEmail,
    subject: `${portalTitle} - Password Reset Verification Link`,
    text: `Hello ${displayName},\n\nWe received a request to reset your ${portalTitle} password.\nClick the verification link below to set a new password (valid for 30 minutes):\n\n${resetUrl}\n\nIf you did not request this, please ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; background: #ffffff;">
        <h2 style="color: #0f172a; margin-top: 0;">${portalTitle}</h2>
        <p style="color: #334155; font-size: 15px;">Hello <strong>${displayName}</strong>,</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6;">
          We verified your registered email and mobile number. Click the button below to open the panel and set a new password.
        </p>
        <div style="margin: 26px 0; text-align: center;">
          <a href="${resetUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; padding: 13px 26px; border-radius: 8px; font-weight: bold; font-size: 15px;">
            Verify &amp; Reset Password
          </a>
        </div>
        <p style="color: #64748b; font-size: 12px; word-break: break-all;">
          Or copy and paste this link in your browser:<br />
          <a href="${resetUrl}" style="color: #059669;">${resetUrl}</a>
        </p>
        <p style="color: #94a3b8; font-size: 12px; margin-bottom: 0;">This verification link will expire in 30 minutes.</p>
      </div>
    `,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `Verification link has been sent to ${cleanEmail}. Please check your inbox to reset your password.`,
  };
};

const resetPasswordWithToken = async ({ userType, token, newPassword, confirmPassword }) => {
  await ensureOnboardingAuthSchema();

  const rawToken = String(token || '').trim();
  if (!rawToken) {
    return { ok: false, statusCode: 400, message: 'Reset token is missing or invalid.' };
  }
  if (!newPassword || String(newPassword).length < 6) {
    return { ok: false, statusCode: 400, message: 'Password must be at least 6 characters long.' };
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return { ok: false, statusCode: 400, message: 'New password and re-entered password do not match.' };
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const [rows] = await db.query(
    `SELECT * FROM password_reset_tokens
     WHERE user_type = ? AND token_hash = ? AND used_at IS NULL
     LIMIT 1`,
    [userType, tokenHash]
  );

  if (rows.length === 0) {
    return { ok: false, statusCode: 400, message: 'Invalid or already used password reset link.' };
  }

  const resetRow = rows[0];
  if (new Date() > new Date(resetRow.expires_at)) {
    return { ok: false, statusCode: 400, message: 'Password reset link has expired. Please request a new one.' };
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  if (userType === 'DELIVERY_AGENT') {
    await db.query('UPDATE delivery_agents SET password = ? WHERE id = ?', [hashedPassword, resetRow.target_id]);
  } else if (userType === 'MERCHANT') {
    await db.query('UPDATE merchants SET password = ? WHERE id = ?', [hashedPassword, resetRow.target_id]);
  } else {
    return { ok: false, statusCode: 400, message: 'Invalid user type.' };
  }

  await db.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?', [resetRow.id]);

  const portalTitle = userType === 'DELIVERY_AGENT' ? 'Earn24 Delivery Agent Panel' : 'Earn24 Merchant Portal';

  emailService
    .sendEmail({
      to: resetRow.email,
      subject: `${portalTitle} - Password Changed Successfully`,
      text: `Hello,\n\nYour password for the ${portalTitle} has been changed successfully. You can now sign in with your new password.\n\nIf you did not perform this change, please contact Earn24 Admin immediately.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; background: #ffffff;">
          <h2 style="color: #059669; margin-top: 0;">Password Changed Successfully</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
            Your password for the <strong>${portalTitle}</strong> has been updated successfully. You can now log in using your new password.
          </p>
          <p style="color: #64748b; font-size: 12px; margin-bottom: 0;">
            If you did not initiate this change, please contact Earn24 Admin support immediately.
          </p>
        </div>
      `,
    })
    .catch((err) => console.warn('[OnboardingAuth] Password change email notification warning:', err.message));

  return {
    ok: true,
    statusCode: 200,
    message: 'Password changed successfully. Please sign in with your new password.',
  };
};

  const sendAccountWelcomeEmail = async ({ roleLabel, name, businessName, email, phoneNumber, note }) => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) return;

    const heading = businessName ? `${roleLabel}: ${businessName}` : roleLabel;
    const extraText = note ? `\n\n${note}` : '';
    const extraHtml = note ? `<p style="color: #0369a1; font-size: 13px; background: #f0f9ff; padding: 10px 12px; border-radius: 6px;">${note}</p>` : '';
    await emailService
      .sendEmail({
        to: cleanEmail,
        subject: `Welcome to Earn24 - ${roleLabel} Registration Successful`,
        text: `Hello ${name || 'Partner'},\n\nYour registration as ${heading} on Earn24 has been completed successfully with mobile number ${phoneNumber}.${extraText}\n\nThank you for partnering with Earn24!`,
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; background: #ffffff;">
          <h2 style="color: #059669; margin-top: 0;">Registration Successful!</h2>
          <p style="color: #334155; font-size: 15px;">Hello <strong>${name || 'Partner'}</strong>,</p>
          <p style="color: #475569; font-size: 14px; line-height: 1.6;">
            Your account as <strong>${heading}</strong> has been registered on Earn24 with verified mobile number <strong>${phoneNumber}</strong>.
          </p>
          ${extraHtml}
          <p style="color: #64748b; font-size: 13px; margin-bottom: 0;">Thank you for partnering with Earn24.</p>
        </div>
      `,
      })
      .catch((err) => console.warn(`[OnboardingAuth] Welcome email warning for ${cleanEmail}:`, err.message));
  };

  const sendDeliveryAgentApprovalEmail = async ({ fullName, email, status, reason }) => {
    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail)) return;
    const isApproved = status === 'APPROVED';

    await emailService
      .sendEmail({
        to: cleanEmail,
        subject: isApproved
          ? 'Earn24 Delivery Agent Account Approved!'
          : 'Earn24 Delivery Agent Application Update',
        text: isApproved
          ? `Hello ${fullName || 'Partner'},\n\nCongratulations! Your documents have been verified and your Earn24 Delivery Agent account is now APPROVED and ACTIVE. You can now log in to accept deliveries.\n\nWelcome aboard!`
          : `Hello ${fullName || 'Partner'},\n\nYour Earn24 Delivery Agent application was not approved.${reason ? ` Reason: ${reason}` : ''}\nPlease contact Earn24 Admin for further details.`,
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; background: #ffffff;">
          <h2 style="color: ${isApproved ? '#059669' : '#dc2626'}; margin-top: 0;">
            ${isApproved ? 'Account Verified &amp; Approved!' : 'Application Rejected'}
          </h2>
          <p style="color: #334155; font-size: 15px;">Hello <strong>${fullName || 'Partner'}</strong>,</p>
          <p style="color: #475569; font-size: 14px; line-height: 1.6;">
            ${isApproved
            ? 'Your documents have been verified by the Earn24 Admin team. Your Delivery Agent account is now <strong>ACTIVE</strong> and ready for delivery assignments.'
            : `Your Delivery Agent registration was not approved.${reason ? `<br/><strong>Reason:</strong> ${reason}` : ''}`}
          </p>
        </div>
      `,
      })
      .catch((err) => console.warn(`[OnboardingAuth] Agent approval email warning for ${cleanEmail}:`, err.message));
  };

  module.exports = {
    normalizePhone,
    normalizeEmail,
    isValidEmail,
    ensureOnboardingAuthSchema,
    validateTaxRegistration,
    sendOnboardingOtp,
    verifyOnboardingOtp,
    consumeVerifiedOnboardingOtp,
    requestPasswordResetLink,
    resetPasswordWithToken,
    sendAccountWelcomeEmail,
    sendDeliveryAgentApprovalEmail,
  };
