import { Resend } from "resend";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.RESEND_FROM_EMAIL || "CarbonClock <onboarding@resend.dev>";

/** Anything a person typed goes into an email as text, never as HTML. */
const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const brandWrap = (title, bodyHtml) => `
  <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
    <h2 style="color: #4f6b1a; margin: 0 0 4px;">CarbonClock</h2>
    <p style="color: #64748b; font-size: 13px; margin: 0 0 24px;">Track · Act · Sustain</p>
    <h3 style="margin: 0 0 12px;">${title}</h3>
    ${bodyHtml}
    <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">
      If you didn't request this, you can safely ignore this email.
    </p>
  </div>
`;

const send = async ({ to, subject, html, logFallbackLabel, logFallbackDetail }) => {
  if (!resend) {
    console.warn(
      `[email.service] RESEND_API_KEY is not set - skipping send. ${logFallbackLabel} for ${to}: ${logFallbackDetail}`
    );
    return { sent: false };
  }
  const { error } = await resend.emails.send({ from: FROM, to, subject, html });
  if (error) {
    console.error(`[email.service] Resend failed to send "${subject}":`, error);
    throw new Error("Failed to send email");
  }
  return { sent: true };
};

export const sendVerificationEmail = ({ to, name, verificationUrl }) =>
  send({
    to,
    subject: "Verify your email for CarbonClock",
    html: brandWrap(
      `Hi ${escapeHtml(name)}, verify your email`,
      `<p>Click below to verify your account and start tracking.</p>
       <a href="${verificationUrl}" style="display:inline-block;background:#4f6b1a;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Verify email</a>
       <p style="color:#64748b;font-size:12px;margin-top:16px;">Or paste this link: ${verificationUrl}</p>
       <p style="color:#94a3b8;font-size:12px;">This link expires in 24 hours.</p>`
    ),
    logFallbackLabel: "Verification link",
    logFallbackDetail: verificationUrl,
  });

/** Someone signed up with an address that already has an account. */
export const sendAlreadyRegisteredEmail = ({ to, name, loginUrl, resetUrl }) =>
  send({
    to,
    subject: "You already have a CarbonClock account",
    html: brandWrap(
      `Hi ${escapeHtml(name)}, you already have an account`,
      `<p>Someone (probably you) just tried to sign up again with this email address. No new account was made.</p>
       <a href="${loginUrl}" style="display:inline-block;background:#4f6b1a;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Sign in</a>
       <p style="color:#64748b;font-size:12px;margin-top:16px;">Forgot your password? <a href="${resetUrl}">Reset it here</a>. If this wasn't you, you can ignore this email.</p>`
    ),
    logFallbackLabel: "Already-registered notice",
    logFallbackDetail: to,
  });

export const sendPasswordResetEmail = ({ to, name, resetUrl }) =>
  send({
    to,
    subject: "Reset your CarbonClock password",
    html: brandWrap(
      `Hi ${escapeHtml(name)}, reset your password`,
      `<p>Click below to choose a new password.</p>
       <a href="${resetUrl}" style="display:inline-block;background:#4f6b1a;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Reset password</a>
       <p style="color:#64748b;font-size:12px;margin-top:16px;">Or paste this link: ${resetUrl}</p>
       <p style="color:#94a3b8;font-size:12px;">This link expires in 1 hour.</p>`
    ),
    logFallbackLabel: "Password reset link",
    logFallbackDetail: resetUrl,
  });

export const sendContactNotification = ({ name, email, subject, message }) => {
  const receiver = process.env.CONTACT_RECEIVER_EMAIL;
  if (!receiver) {
    console.warn("[email.service] CONTACT_RECEIVER_EMAIL is not set - contact submission stored but not emailed");
    return { sent: false };
  }
  // Strip CR/LF from user-supplied fields so nothing can inject extra email headers.
  const clean = (s) => String(s || "").replace(/[\r\n]+/g, " ");
  const safe = (s) => escapeHtml(clean(s));
  return send({
    to: receiver,
    subject: `[Contact] ${clean(subject) || "New message"} — from ${clean(name)}`,
    html: brandWrap(
      "New contact form submission",
      `<p><strong>From:</strong> ${safe(name)} (${safe(email)})</p>
       <p><strong>Subject:</strong> ${safe(subject)}</p>
       <p style="white-space:pre-wrap;border-left:3px solid #4f6b1a;padding-left:12px;">${escapeHtml(String(message || ""))}</p>`
    ),
    logFallbackLabel: "Contact submission",
    logFallbackDetail: `${name} <${email}>: ${message}`,
  });
};
