const nodemailer = require("nodemailer");

let warnedMissingConfig = false;

function parseNotifyRecipients() {
  const raw = process.env.CONSULTATION_NOTIFY_TO || process.env.CONSULTATION_EMAIL_TO || "";
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isConsultationEmailConfigured() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const to = parseNotifyRecipients();
  return Boolean(host && user && pass && to.length > 0);
}

function createTransporter() {
  if (!isConsultationEmailConfigured()) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function fromAddress() {
  return (
    process.env.SMTP_FROM ||
    process.env.EMAIL_FROM ||
    process.env.SMTP_USER ||
    "noreply@legalnotion.in"
  );
}

/**
 * Sends a plain-text email about a new consultation. Call from the controller after save;
 * failures are logged only; the API still returns 201.
 *
 * @param {{ name: string, email: string, phone: string, message: string, createdAt?: Date }} lead
 */
async function notifyConsultationReceived(lead) {
  if (String(process.env.CONSULTATION_EMAIL_ENABLED || "").toLowerCase() === "false") {
    return;
  }
  const to = parseNotifyRecipients();
  const transport = createTransporter();
  if (!transport) {
    if (!warnedMissingConfig) {
      warnedMissingConfig = true;
      console.warn(
        "[consultation email] Skipping notify: set SMTP_HOST, SMTP_USER, SMTP_PASS, and CONSULTATION_NOTIFY_TO (or set CONSULTATION_EMAIL_ENABLED=false to silence this warning)."
      );
    }
    return;
  }

  const subject =
    process.env.CONSULTATION_EMAIL_SUBJECT || "New free consultation request — Legal Notion";
  const lines = [
    "A new consultation was submitted from the website.",
    "",
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone || "(not provided)"}`,
    "",
    "Message:",
    lead.message,
    "",
    lead.createdAt ? `Submitted at: ${lead.createdAt.toISOString()}` : "",
  ];
  const text = lines.filter(Boolean).join("\n");

  await transport.sendMail({
    from: fromAddress(),
    to: to.join(", "),
    replyTo: lead.email,
    subject,
    text,
  });
}

module.exports = {
  notifyConsultationReceived,
  isConsultationEmailConfigured,
};
