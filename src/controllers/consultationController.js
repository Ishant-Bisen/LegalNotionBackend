const { Consultation } = require("../models/Consultation");
const { notifyConsultationReceived } = require("../services/consultationNotifyEmail");

/** Basic email shape; good enough for lead capture. */
function isValidEmail(value) {
  const s = String(value).trim();
  if (!s) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(s);
}

function clientError(res, status, msg) {
  return res.status(status).json({ error: msg, message: msg });
}

/**
 * POST /api/consultations — public, JSON body: name, email, phone (optional), message.
 */
async function submitConsultation(req, res, next) {
  try {
    const raw = req.body;
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
      return clientError(
        res,
        400,
        "Expected JSON with name, email, and message. Send Content-Type: application/json."
      );
    }

    const name = raw.name != null ? String(raw.name).trim() : "";
    const email = raw.email != null ? String(raw.email).trim() : "";
    const phone =
      raw.phone != null && String(raw.phone).trim() !== "" ? String(raw.phone).trim() : "";
    const message = raw.message != null ? String(raw.message).trim() : "";

    if (!name) {
      return clientError(res, 400, "name is required.");
    }
    if (!email) {
      return clientError(res, 400, "email is required.");
    }
    if (!isValidEmail(email)) {
      return clientError(res, 400, "email must be a valid email address.");
    }
    if (!message) {
      return clientError(res, 400, "message is required.");
    }

    const doc = await Consultation.create({
      name,
      email: email.toLowerCase(),
      phone,
      message,
    });

    console.log("[consultation] Saved id=", String(doc._id));

    notifyConsultationReceived({
      name,
      email: email.toLowerCase(),
      phone,
      message,
      createdAt: doc.createdAt,
    }).catch((err) => {
      console.error(
        "[consultation email] Async handler:",
        err.message || err,
        err.code ? `(code ${err.code})` : ""
      );
    });

    return res.status(201).json({ ok: true });
  } catch (e) {
    next(e);
  }
}

module.exports = { submitConsultation };
