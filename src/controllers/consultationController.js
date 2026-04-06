const { Consultation } = require("../models/Consultation");
const { notifyConsultationReceived } = require("../services/consultationNotifyEmail");
const mongoose = require("mongoose");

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
    // Use warn so hosts that down-rank console.log still show consultation traffic.
    console.warn("[consultation] POST /api/consultations — handler running");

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

    const id = String(doc._id);
    console.warn("[consultation] Saved id=", id);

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

    res.setHeader("X-Consultation-Id", id);
    return res.status(201).json({ ok: true, id });
  } catch (e) {
    next(e);
  }
}

/**
 * GET /api/consultations — admin list endpoint.
 */
async function listConsultations(_req, res, next) {
  try {
    const list = await Consultation.find({}).sort({ createdAt: -1 }).lean();
    return res.json(list);
  } catch (e) {
    next(e);
  }
}

/**
 * GET /api/consultations/:id — admin detail endpoint.
 */
async function getConsultation(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return clientError(res, 400, "Invalid consultation id");
    }

    const doc = await Consultation.findById(id).lean();
    if (!doc) {
      return clientError(res, 404, "Consultation not found");
    }

    return res.json(doc);
  } catch (e) {
    next(e);
  }
}

/**
 * DELETE /api/consultations/:id — admin-only cleanup endpoint.
 */
async function deleteConsultation(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return clientError(res, 400, "Invalid consultation id");
    }

    const doc = await Consultation.findByIdAndDelete(id).lean();
    if (!doc) {
      return clientError(res, 404, "Consultation not found");
    }

    return res.status(204).send();
  } catch (e) {
    next(e);
  }
}

module.exports = {
  submitConsultation,
  listConsultations,
  getConsultation,
  deleteConsultation,
};
