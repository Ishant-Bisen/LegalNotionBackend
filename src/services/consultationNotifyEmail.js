const nodemailer = require("nodemailer");

function parseNotifyRecipients() {
  const raw = process.env.CONSULTATION_NOTIFY_TO || process.env.CONSULTATION_EMAIL_TO || "";
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** If sending to primary address(es) fails, we retry once to this inbox (e.g. personal Gmail). */
function parseFallbackRecipients() {
  const raw =
    process.env.CONSULTATION_NOTIFY_FALLBACK ||
    process.env.CONSULTATION_FALLBACK_TO ||
    "";
  return String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function missingConsultationEmailEnvKeys() {
  const missing = [];
  if (!process.env.SMTP_HOST) missing.push("SMTP_HOST");
  if (!process.env.SMTP_USER) missing.push("SMTP_USER");
  if (!process.env.SMTP_PASS) missing.push("SMTP_PASS");
  const to = parseNotifyRecipients();
  if (!to.length) missing.push("CONSULTATION_NOTIFY_TO (or CONSULTATION_EMAIL_TO)");
  return missing;
}

function isConsultationEmailConfigured() {
  return missingConsultationEmailEnvKeys().length === 0;
}

/** One line at boot so Render logs show whether notify will run. */
function logConsultationEmailStartup() {
  const disabled =
    String(process.env.CONSULTATION_EMAIL_ENABLED || "").toLowerCase() === "false";
  if (disabled) {
    console.log("[consultation email] Startup: disabled (CONSULTATION_EMAIL_ENABLED=false)");
    return;
  }
  if (isConsultationEmailConfigured()) {
    const host = process.env.SMTP_HOST;
    console.log(
      "[consultation email] Startup: ready (SMTP_HOST=" +
        (host ? String(host) : "") +
        ", CONSULTATION_NOTIFY_TO set)"
    );
    return;
  }
  console.warn(
    "[consultation email] Startup: NOT configured — set:",
    missingConsultationEmailEnvKeys().join(", ")
  );
}

function createTransporter() {
  if (!isConsultationEmailConfigured()) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465;
  const debugSmtp =
    String(process.env.CONSULTATION_SMTP_DEBUG || "").toLowerCase() === "true" ||
    process.env.CONSULTATION_SMTP_DEBUG === "1";

  /** GoDaddy / port 587 usually needs explicit STARTTLS (requireTLS). */
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure && port === 587,
    connectionTimeout: 45_000,
    greetingTimeout: 30_000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    ...(debugSmtp ? { debug: true, logger: console } : {}),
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
    console.log("[consultation email] Skipped: CONSULTATION_EMAIL_ENABLED=false");
    return;
  }
  const to = parseNotifyRecipients();
  const transport = createTransporter();
  if (!transport) {
    console.warn(
      "[consultation email] Skipped (missing env):",
      missingConsultationEmailEnvKeys().join(", ")
    );
    return;
  }

  console.log("[consultation email] Sending to", to.join(", "));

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
  const from = fromAddress();
  const fallback = parseFallbackRecipients();

  async function sendTo(toList) {
    if (!toList.length) return null;
    return transport.sendMail({
      from,
      to: toList.join(", "),
      replyTo: lead.email,
      subject,
      text,
    });
  }

  try {
    const info = await sendTo(to);
    console.log(
      "[consultation email] Sent OK to",
      to.join(", "),
      "messageId=",
      info.messageId || "(none)"
    );
  } catch (err) {
    console.error("[consultation email] Primary send failed:", err.message);
    if (err.code) console.error("[consultation email] code:", err.code);
    if (err.response) console.error("[consultation email] smtp response:", err.response);
    if (err.command) console.error("[consultation email] smtp command:", err.command);

    if (fallback.length) {
      try {
        const info2 = await sendTo(fallback);
        console.log(
          "[consultation email] Sent OK to FALLBACK",
          fallback.join(", "),
          "messageId=",
          info2.messageId || "(none)"
        );
      } catch (err2) {
        console.error("[consultation email] Fallback send also failed:", err2.message);
        if (err2.response) console.error("[consultation email] smtp response:", err2.response);
        throw err2;
      }
    } else {
      throw err;
    }
  }
}

module.exports = {
  notifyConsultationReceived,
  isConsultationEmailConfigured,
  logConsultationEmailStartup,
};
