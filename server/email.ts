import nodemailer from 'nodemailer';

interface OtpData {
    otp: string;
    expiresAt: number;
    lastSentAt: number;
    attempts: number;
}

// In-memory OTP storage: normalized email -> OtpData
const otpStore = new Map<string, OtpData>();

// Periodic cleanup of expired entries (every 5 minutes)
const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [email, data] of otpStore.entries()) {
        if (now > data.expiresAt) {
            otpStore.delete(email);
        }
    }
}, 5 * 60 * 1000);
if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
}

export function getTransporter() {
    const user = process.env.SMTP_USER || process.env.EMAIL_USER;
    const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
    const host = process.env.SMTP_HOST || (user?.includes('@gmail.com') ? 'smtp.gmail.com' : undefined);
    const port = parseInt(process.env.SMTP_PORT || '465', 10);
    const secure = process.env.SMTP_SECURE !== 'false' && port === 465;

    if (!user || !pass) {
        return null;
    }

    return nodemailer.createTransport({
        host: host || 'smtp.gmail.com',
        port,
        secure,
        auth: {
            user,
            pass: pass.replace(/\s+/g, ''), // Strip spaces from Gmail app passwords
        },
    });
}

export function canRequestOtp(email: string, cooldownSec = 60): { allowed: boolean; waitSeconds: number } {
    const normalized = email.trim().toLowerCase();
    const existing = otpStore.get(normalized);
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

export function generateAndStoreOtp(email: string, ttlMinutes = 10): string {
    const normalized = email.trim().toLowerCase();
    // 6-digit numeric OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const now = Date.now();

    otpStore.set(normalized, {
        otp,
        expiresAt: now + ttlMinutes * 60 * 1000,
        lastSentAt: now,
        attempts: 0,
    });

    return otp;
}

export function verifyStoredOtp(email: string, enteredOtp: string): { valid: boolean; message: string } {
    const normalized = email.trim().toLowerCase();
    const existing = otpStore.get(normalized);

    if (!existing) {
        return { valid: false, message: 'No verification code found. Please request a new OTP.' };
    }

    if (Date.now() > existing.expiresAt) {
        otpStore.delete(normalized);
        return { valid: false, message: 'Verification code has expired. Please request a new one.' };
    }

    if (existing.attempts >= 5) {
        otpStore.delete(normalized);
        return { valid: false, message: 'Too many incorrect attempts. Please request a new OTP.' };
    }

    if (existing.otp !== enteredOtp.trim()) {
        existing.attempts += 1;
        return { valid: false, message: 'Incorrect verification code. Please check and try again.' };
    }

    // Success: consume OTP so it cannot be reused
    otpStore.delete(normalized);
    return { valid: true, message: 'Email verified successfully.' };
}

export async function sendOtpEmail(email: string, otp: string): Promise<{ success: boolean; message: string; devMode?: boolean }> {
    const normalized = email.trim().toLowerCase();
    const transporter = getTransporter();

    console.log(`\n============================================================`);
    console.log(`[VERTI-DX OTP] Code for <${normalized}>: [ ${otp} ]`);
    console.log(`============================================================\n`);

    if (!transporter) {
        console.warn(`[SMTP Warning] SMTP credentials (SMTP_USER & SMTP_PASS) not found in .env.`);
        console.warn(`[SMTP Warning] Simulated email delivery. OTP logged above for testing.`);
        return {
            success: true,
            devMode: true,
            message: 'Verification code generated! (Dev mode: check server console or configure SMTP)',
        };
    }

    const fromAddress = process.env.SMTP_FROM || `"VertiDx Support" <${process.env.SMTP_USER}>`;

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>VertiDx Email Verification</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f0fdf4; margin: 0; padding: 24px; }
        .card { max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; padding: 36px 28px; box-shadow: 0 4px 16px rgba(5, 150, 105, 0.08); text-align: center; }
        .logo { font-size: 26px; font-weight: 800; color: #059669; letter-spacing: -0.5px; margin-bottom: 8px; }
        .subtitle { font-size: 14px; color: #64748b; margin-bottom: 24px; }
        .otp-box { background: #f8fafc; border: 2px dashed #059669; border-radius: 12px; padding: 20px; margin: 24px 0; display: inline-block; width: 85%; }
        .otp-code { font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #0f172a; margin: 0; font-family: 'Courier New', monospace; }
        .expiry { font-size: 13px; color: #dc2626; margin-top: 10px; font-weight: 500; }
        .info { font-size: 14px; color: #475569; line-height: 1.6; margin-top: 16px; }
        .footer { font-size: 12px; color: #94a3b8; margin-top: 32px; border-top: 1px solid #f1f5f9; padding-top: 16px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="logo">🌿 VertiDx</div>
        <div class="subtitle">Secure Healthcare Authentication</div>
        <p class="info">Hello,</p>
        <p class="info">Thank you for registering with <strong>VertiDx</strong>. Use the verification code below to verify your email address:</p>
        
        <div class="otp-box">
          <div class="otp-code">${otp}</div>
          <div class="expiry">Expires in 10 minutes</div>
        </div>

        <p class="info">If you did not request this verification code, please ignore this email. No account will be created without this verification.</p>
        
        <div class="footer">
          &copy; ${new Date().getFullYear()} VertiDx / VertEase. All rights reserved.
        </div>
      </div>
    </body>
    </html>
    `;

    try {
        await transporter.sendMail({
            from: fromAddress,
            to: normalized,
            subject: `Your VertiDx Verification Code: ${otp}`,
            text: `Your VertiDx verification code is: ${otp}. It will expire in 10 minutes. If you did not request this, please ignore.`,
            html: htmlContent,
        });

        return {
            success: true,
            devMode: false,
            message: `Verification code sent to ${normalized}. Please check your inbox.`,
        };
    } catch (err: any) {
        console.error('Failed to send email via SMTP:', err);
        throw new Error(`Failed to deliver email: ${err.message || String(err)}`);
    }
}
