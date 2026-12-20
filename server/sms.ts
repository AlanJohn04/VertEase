interface SmsOtpData {
  otp: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

// In-memory OTP store: normalized phone number -> SmsOtpData
const smsOtpStore = new Map<string, SmsOtpData>();

// Periodic cleanup of expired entries (every 5 minutes)
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [phone, data] of smsOtpStore.entries()) {
    if (now > data.expiresAt) {
      smsOtpStore.delete(phone);
    }
  }
}, 5 * 60 * 1000);

if (typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

/**
 * Normalizes phone numbers to standard E.164-compatible format.
 * Defaults to +91 (India) if a 10-digit number is provided.
 */
export function normalizePhoneNumber(phone: string): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+')) {
    return `+${digitsOnly}`;
  }

  // 10 digits (e.g. Indian mobile number) -> default to +91
  if (digitsOnly.length === 10) {
    return `+91${digitsOnly}`;
  }

  // 12 digits starting with 91 -> +91...
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return `+${digitsOnly}`;
  }

  // Otherwise prefix with '+' if long enough
  return digitsOnly.length >= 7 ? `+${digitsOnly}` : digitsOnly;
}

/**
 * Check if requesting an SMS OTP is currently allowed (60-second cooldown).
 */
export function canRequestSmsOtp(phone: string, cooldownSec = 60): { allowed: boolean; waitSeconds: number } {
  const normalized = normalizePhoneNumber(phone);
  const existing = smsOtpStore.get(normalized);
  if (!existing) {
    return { allowed: true, waitSeconds: 0 };
  }

  const elapsedMs = Date.now() - existing.lastSentAt;
  const cooldownMs = cooldownSec * 1000;
  if (elapsedMs < cooldownMs) {
    const waitSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
    return { allowed: false, waitSeconds };
  }

  return { allowed: true, waitSeconds: 0 };
}

/**
 * Generates a 6-digit OTP and stores it for the phone number.
 */
export function generateAndStoreSmsOtp(phone: string, ttlMinutes = 10): string {
  const normalized = normalizePhoneNumber(phone);
  // 6-digit numeric OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const now = Date.now();

  smsOtpStore.set(normalized, {
    otp,
    expiresAt: now + ttlMinutes * 60 * 1000,
    lastSentAt: now,
    attempts: 0,
  });

  return otp;
}

/**
 * Verifies the entered OTP for the phone number.
 */
export function verifyStoredSmsOtp(phone: string, enteredOtp: string): { valid: boolean; message: string } {
  const normalized = normalizePhoneNumber(phone);
  const existing = smsOtpStore.get(normalized);

  if (!existing) {
    return { valid: false, message: 'No verification code found. Please request a new SMS OTP.' };
  }

  if (Date.now() > existing.expiresAt) {
    smsOtpStore.delete(normalized);
    return { valid: false, message: 'Verification code has expired. Please request a new SMS OTP.' };
  }

  if (existing.attempts >= 5) {
    smsOtpStore.delete(normalized);
    return { valid: false, message: 'Too many incorrect attempts. Please request a new SMS OTP.' };
  }

  if (existing.otp !== enteredOtp.trim()) {
    existing.attempts += 1;
    return { valid: false, message: 'Incorrect verification code. Please check your SMS and try again.' };
  }

  // Consume OTP on success so it cannot be reused
  smsOtpStore.delete(normalized);
  return { valid: true, message: 'Phone number verified successfully.' };
}

/**
 * Sends the SMS OTP using Twilio (if credentials configured) or simulated dev fallback.
 */
export async function sendSmsOtp(
  phone: string,
  otp: string
): Promise<{ success: boolean; message: string; devMode?: boolean; otp?: string; to: string }> {
  const normalized = normalizePhoneNumber(phone);

  console.log(`\n============================================================`);
  console.log(`📱 [VERTEASE SMS OTP] Code for <${normalized}>: [ ${otp} ]`);
  console.log(`============================================================\n`);

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_PHONE_NUMBER;

  if (accountSid && authToken && fromNumber) {
    try {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const bodyParams = new URLSearchParams({
        To: normalized,
        From: fromNumber,
        Body: `Your VertEase verification code is ${otp}. Valid for 10 minutes. Do not share this code.`,
      });

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || `Twilio API error (Status ${response.status})`);
      }

      return {
        success: true,
        message: `Verification code sent via SMS to ${normalized}`,
        devMode: false,
        to: normalized,
      };
    } catch (err: any) {
      console.error('Failed to send SMS via Twilio:', err.message || err);
      // Fallback to dev mode so registration does not completely halt
      return {
        success: true,
        message: `SMS delivery fallback: code generated!`,
        devMode: true,
        otp,
        to: normalized,
      };
    }
  }

  // Dev / Testing mode when Twilio is not configured
  return {
    success: true,
    message: `Verification code sent to ${normalized} via SMS! (Dev mode: check terminal or use code below)`,
    devMode: true,
    otp,
    to: normalized,
  };
}

