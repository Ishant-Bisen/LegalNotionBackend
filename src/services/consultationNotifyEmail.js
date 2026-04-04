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

/** Strip display name so "Site <a@b.com>" and "a@b.com" compare equal. */
function emailOnlyForCompare(addr) {
  const s = String(addr || "").trim();
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).toLowerCase();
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
    const authUser = process.env.SMTP_USER;
    const fromResolved = fromAddress();
    if (
      authUser &&
      emailOnlyForCompare(fromResolved) !== emailOnlyForCompare(authUser) &&
      String(process.env.SMTP_USE_AUTH_USER_AS_FROM || "").toLowerCase() !== "true"
    ) {
      console.warn(
        "[consultation email] Startup: From differs from SMTP_USER — GoDaddy often drops or filters this. " +
          "Set SMTP_FROM to the same mailbox as SMTP_USER, or set SMTP_USE_AUTH_USER_AS_FROM=true."
      );
      console.warn("[consultation email] Startup: SMTP_USER=", authUser, "From=", fromResolved);
    }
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
  if (String(process.env.SMTP_USE_AUTH_USER_AS_FROM || "").toLowerCase() === "true") {
    return process.env.SMTP_USER || "noreply@legalnotion.in";
  }
  return (
    process.env.SMTP_FROM ||
    process.env.EMAIL_FROM ||
    process.env.SMTP_USER ||
    "noreply@legalnotion.in"
  );
}

function logSmtpSendResult(prefix, info) {
  if (!info) return;
  console.log(prefix, "messageId=", info.messageId || "(none)");
  if (info.response) console.log(prefix, "SMTP last line:", info.response);
  if (info.accepted && info.accepted.length)
    console.log(prefix, "accepted:", info.accepted.join(", "));
  if (info.rejected && info.rejected.length)
    console.warn(prefix, "rejected:", info.rejected.join(", "));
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
  console.log("[consultation email] Envelope From:", from);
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
    console.log("[consultation email] Sent OK to", to.join(", "));
    logSmtpSendResult("[consultation email]", info);
  } catch (err) {
    console.error("[consultation email] Primary send failed:", err.message);
    if (err.code) console.error("[consultation email] code:", err.code);
    if (err.response) console.error("[consultation email] smtp response:", err.response);
    if (err.command) console.error("[consultation email] smtp command:", err.command);

    if (fallback.length) {
      try {
        const info2 = await sendTo(fallback);
        console.log("[consultation email] Sent OK to FALLBACK", fallback.join(", "));
        logSmtpSendResult("[consultation email] FALLBACK", info2);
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
