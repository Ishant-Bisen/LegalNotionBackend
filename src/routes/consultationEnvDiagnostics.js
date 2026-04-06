const crypto = require("crypto");
const { getConsultationEnvDiagnostic } = require("../services/consultationNotifyEmail");

function safeEqualSecret(a, b) {
  const x = Buffer.from(String(a || ""), "utf8");
  const y = Buffer.from(String(b || ""), "utf8");
  if (x.length !== y.length || x.length === 0) return false;
  return crypto.timingSafeEqual(x, y);
}

/**
 * GET /health/consultation-email-env
 * Header: X-Consultation-Env-Secret must equal CONSULTATION_ENV_CHECK_SECRET (min 16 chars).
 * Returns masked env snapshot — no passwords. Remove secret from Render when done auditing.
 */
function consultationEnvDiagnosticsHandler(req, res) {
  const expected = process.env.CONSULTATION_ENV_CHECK_SECRET;
  if (!expected || String(expected).length < 16) {
    return res.status(404).end();
  }
  const got = req.get("X-Consultation-Env-Secret") || "";
  if (!safeEqualSecret(got, expected)) {
    return res.status(404).end();
  }
  res.json(getConsultationEnvDiagnostic());
}

module.exports = { consultationEnvDiagnosticsHandler };
