/**
 * Onboardly — Welcome Email Module
 *
 * Sends a branded welcome email via Resend when someone signs up.
 * Falls back gracefully if RESEND_API_KEY is not configured.
 *
 * Resend free tier: 3,000 emails/month
 * Docs: https://resend.com/docs/send-with-nodejs
 */

const FROM_EMAIL = process.env.FROM_EMAIL || 'Onboardly <hello@onboardly.com>';
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const APP_URL = process.env.APP_URL || 'http://localhost:3000';

let resendClient = null;

// Validate config at startup
if (RESEND_API_KEY) {
  if (FROM_EMAIL === 'Onboardly <hello@onboardly.com>') {
    console.warn('  ⚠️  FROM_EMAIL is using the default (hello@onboardly.com).');
    console.warn('     Set FROM_EMAIL to a verified domain in Render to actually send emails.');
  }
  console.log('  ✉️  Resend configured — welcome emails enabled');
  console.log('  📧  From:', FROM_EMAIL);
}

// Lazy-load Resend so the server still starts without the API key set
function getResendClient() {
  if (!RESEND_API_KEY) return null;
  if (!resendClient) {
    const { Resend } = require('resend');
    resendClient = new Resend(RESEND_API_KEY);
  }
  return resendClient;
}

/**
 * Send a welcome email to a new subscriber.
 * Returns { sent: boolean, error?: string }
 */
async function sendWelcomeEmail(email) {
  const resend = getResendClient();

  if (!resend) {
    console.log(`  ⚠️  Skipping welcome email for ${email} (RESEND_API_KEY not set)`);
    return { sent: false, error: 'RESEND_API_KEY not configured' };
  }

  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: email,
      subject: 'Welcome to Onboardly — let\'s get started! 🎉',
      html: welcomeEmailTemplate(email),
    });

    if (error) {
      console.error(`  ❌ Failed to send welcome email to ${email}:`, error.message);
      return { sent: false, error: error.message };
    }

    console.log(`  ✉️  Welcome email sent to ${email} (Resend ID: ${data.id})`);
    return { sent: true };
  } catch (err) {
    console.error(`  ❌ Failed to send welcome email to ${email}:`, err.message);
    return { sent: false, error: err.message };
  }
}

/**
 * Welcome email HTML template
 */
function welcomeEmailTemplate(email) {
  const appUrl = APP_URL;
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#0a0b0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0a0b0f;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#161820;border-radius:16px;border:1px solid #1e2130;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:40px 40px 24px;text-align:center;">
              <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr>
                  <td style="width:40px;height:40px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:10px;text-align:center;vertical-align:middle;">
                    <span style="color:white;font-size:20px;font-weight:900;line-height:40px;">O</span>
                  </td>
                  <td style="padding-left:10px;">
                    <span style="color:#f1f1f3;font-size:18px;font-weight:800;letter-spacing:-0.5px;">Onboardly</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:0 40px 32px;">
              <h1 style="color:#f1f1f3;font-size:24px;font-weight:800;line-height:1.3;margin:0 0 12px;letter-spacing:-0.5px;">
                You're on the list! 🎉
              </h1>
              <p style="color:#9ca3b0;font-size:15px;line-height:1.6;margin:0 0 24px;">
                Thanks for joining Onboardly. We're building the simplest way to automate your client onboarding — from contract to project setup, all on autopilot.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                <tr>
                  <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:10px;text-align:center;">
                    <a href="${appUrl}" style="display:inline-block;padding:14px 32px;color:white;font-size:15px;font-weight:700;text-decoration:none;letter-spacing:-0.3px;">
                      Explore Onboardly →
                    </a>
                  </td>
                </tr>
              </table>
              <p style="color:#6b7280;font-size:13px;line-height:1.5;margin:0;">
                We'll send you updates as we launch new features. You can unsubscribe anytime — but we think you'll want to stick around.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:0 40px 32px;border-top:1px solid #1e2130;padding-top:24px;">
              <p style="color:#6b7280;font-size:12px;line-height:1.5;margin:0;">
                Sent to ${email} · Onboardly, Inc.<br/>
                <a href="#" style="color:#6366f1;text-decoration:none;">Unsubscribe</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

module.exports = { sendWelcomeEmail };
