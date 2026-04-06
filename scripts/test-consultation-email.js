/**
 * Local SMTP test — no HTTP server, no CORS.
 * Usage: copy SMTP_* and CONSULTATION_NOTIFY_TO into .env, then:
 *   npm run test:consultation-email
 */
require("dotenv").config();

const {
  notifyConsultationReceived,
  isConsultationEmailConfigured,
} = require("../src/services/consultationNotifyEmail");

async function main() {
  if (String(process.env.CONSULTATION_EMAIL_ENABLED || "").toLowerCase() === "false") {
    console.error("CONSULTATION_EMAIL_ENABLED=false — enable it or unset for this test.");
    process.exit(1);
  }
  if (!isConsultationEmailConfigured()) {
    console.error(
      "SMTP not fully configured. In .env set: SMTP_HOST, SMTP_USER, SMTP_PASS, CONSULTATION_NOTIFY_TO"
    );
    process.exit(1);
  }

  console.log("Sending test consultation email (see [consultation email] lines below)…");
  try {
    await notifyConsultationReceived({
      name: "Local SMTP test",
      email: "local-test@example.com",
      phone: "",
      message: "Sent from scripts/test-consultation-email.js — safe to ignore.",
      createdAt: new Date(),
    });
    console.log("Finished without thrown error. Check inbox / spam and logs above.");
  } catch (e) {
    console.error("Send failed:", e.message || e);
    if (e.response) console.error("SMTP response:", e.response);
    process.exit(1);
  }
}

main();
