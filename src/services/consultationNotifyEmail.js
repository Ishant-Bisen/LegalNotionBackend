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
    socketTimeout: 60_000,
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

/** For diagnostics only — never log full addresses in production logs. */
function maskEmailForReport(value) {
  const s = String(value || "").trim();
  if (!s) return "(empty)";
  const bracket = s.match(/<([^>]+)>/);
  const candidate = bracket ? bracket[1] : s;
  if (!candidate.includes("@")) return "(set, not a plain email — verify SMTP_FROM / EMAIL_FROM)";
  const [local, domain] = candidate.split("@");
  if (!domain) return "(invalid)";
  const head = local.length > 0 ? local[0] : "?";
  return `${head}***@${domain}`;
}

/**
 * Safe snapshot of consultation/SMTP-related env (masked, no secrets). Use with CONSULTATION_ENV_CHECK_SECRET.
 */
function getConsultationEnvDiagnostic() {
  const disabled = String(process.env.CONSULTATION_EMAIL_ENABLED || "").toLowerCase() === "false";
  const port = Number(process.env.SMTP_PORT || 587);
  const secureFlag = String(process.env.SMTP_SECURE || "").toLowerCase() === "true";
  const effectiveSecure = secureFlag || port === 465;
  const host = process.env.SMTP_HOST || "";
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS;
  const passSet = Boolean(pass && String(pass).length > 0);
  const to = parseNotifyRecipients();
  const fb = parseFallbackRecipients();
  const missing = missingConsultationEmailEnvKeys();
  const fromResolved = fromAddress();
  const authUser = process.env.SMTP_USER || "";
  const warnings = [];
  if (disabled) {
    warnings.push("CONSULTATION_EMAIL_ENABLED=false — outbound notify is disabled.");
  } else if (missing.length) {
    warnings.push("Missing: " + missing.join(", "));
  }
  if (
    !disabled &&
    authUser &&
    emailOnlyForCompare(fromResolved) !== emailOnlyForCompare(authUser) &&
    String(process.env.SMTP_USE_AUTH_USER_AS_FROM || "").toLowerCase() !== "true"
  ) {
    warnings.push("From differs from SMTP_USER (may affect GoDaddy delivery).");
  }
  const debugSmtp =
    String(process.env.CONSULTATION_SMTP_DEBUG || "").toLowerCase() === "true" ||
    process.env.CONSULTATION_SMTP_DEBUG === "1";

  return {
    ok: true,
    consultation_email_enabled: !disabled,
    is_fully_configured: !disabled && missing.length === 0,
    missing_keys: missing,
    warnings,
    notify: {
      primary_count: to.length,
      primary_masked: to.map((e) => maskEmailForReport(e)),
      fallback_count: fb.length,
      fallback_masked: fb.map((e) => maskEmailForReport(e)),
    },
    smtp: {
      host_set: Boolean(host),
      host: host || null,
      port,
      SMTP_SECURE_env: secureFlag,
      effective_secure: effectiveSecure,
      require_tls_for_587: !effectiveSecure && port === 587,
      user_set: Boolean(user),
      user_masked: maskEmailForReport(user),
      pass_set: passSet,
      SMTP_FROM_set: Boolean(process.env.SMTP_FROM),
      EMAIL_FROM_set: Boolean(process.env.EMAIL_FROM),
      SMTP_USE_AUTH_USER_AS_FROM:
        String(process.env.SMTP_USE_AUTH_USER_AS_FROM || "").toLowerCase() === "true",
      from_resolved_masked: maskEmailForReport(fromResolved),
    },
    extras: {
      CONSULTATION_EMAIL_SUBJECT_set: Boolean(process.env.CONSULTATION_EMAIL_SUBJECT),
      CONSULTATION_SMTP_DEBUG: debugSmtp,
    },
  };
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

  /**
   * One SMTP transaction per address. GoDaddy often rejects multi-recipient sends that mix
   * domain mailboxes with external addresses (e.g. Gmail) in a single DATA.
   */
  async function sendEach(recipients, tag) {
    if (!recipients.length) return { okCount: 0, failures: [] };
    let okCount = 0;
    const failures = [];
    for (const addr of recipients) {
      try {
        const info = await transport.sendMail({
          from,
          to: addr,
          replyTo: lead.email,
          subject,
          text,
        });
        okCount += 1;
        console.log(`[consultation email] Sent OK (${tag}) →`, addr);
        logSmtpSendResult(`[consultation email] ${tag}`, info);
      } catch (err) {
        console.error(`[consultation email] Failed (${tag}) →`, addr, err.message || err);
        if (err.code) console.error("[consultation email] code:", err.code);
        if (err.response) console.error("[consultation email] smtp response:", err.response);
        if (err.command) console.error("[consultation email] smtp command:", err.command);
        failures.push({ addr, err });
      }
    }
    return { okCount, failures };
  }

  const primary = await sendEach(to, "primary");

  if (primary.okCount > 0 && primary.failures.length > 0) {
    console.warn(
      "[consultation email] Partial primary success:",
      primary.okCount,
      "ok,",
      primary.failures.length,
      "failed:",
      primary.failures.map((f) => f.addr).join(", ")
    );
  }

  const allPrimaryFailed = to.length > 0 && primary.okCount === 0;
  if (allPrimaryFailed && fallback.length) {
    console.warn("[consultation email] All primary recipients failed; trying fallback list");
    const fb = await sendEach(fallback, "fallback");
    if (fb.okCount === 0 && fallback.length > 0) {
      const last = fb.failures[fb.failures.length - 1]?.err;
      if (last) throw last;
    }
  } else if (allPrimaryFailed) {
    const last = primary.failures[primary.failures.length - 1]?.err;
    if (last) throw last;
  }
}

module.exports = {
  notifyConsultationReceived,
  isConsultationEmailConfigured,
  logConsultationEmailStartup,
  getConsultationEnvDiagnostic,
};
