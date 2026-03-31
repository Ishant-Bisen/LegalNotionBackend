const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");
const { Candidate, CANDIDATE_STATUSES } = require("../models/Candidate");
const { UPLOAD_ROOT } = require("../config/resumeUpload");

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function notFound() {
  const err = new Error("Candidate not found");
  err.statusCode = 404;
  return err;
}

function parsePassoutYear(value) {
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n)) return NaN;
  return n;
}

async function unlinkSafe(filePath) {
  try {
    await fs.unlink(filePath);
  } catch {
    /* ignore */
  }
}

async function createCandidate(req, res, next) {
  try {
    const file = req.file;
    if (!file) {
      return next(badRequest("resume PDF file is required (form field name: resume)."));
    }
    const { name, email, college, location, passoutYear } = req.body;
    if (
      name == null ||
      String(name).trim() === "" ||
      email == null ||
      String(email).trim() === "" ||
      college == null ||
      String(college).trim() === "" ||
      location == null ||
      String(location).trim() === "" ||
      passoutYear == null ||
      String(passoutYear).trim() === ""
    ) {
      await unlinkSafe(file.path);
      return next(
        badRequest(
          "name, email, college, location, passoutYear, and resume (PDF) are required."
        )
      );
    }
    const year = parsePassoutYear(passoutYear);
    if (Number.isNaN(year) || year < 1970 || year > 2040) {
      await unlinkSafe(file.path);
      return next(badRequest("passoutYear must be a number between 1970 and 2040."));
    }
    const doc = await Candidate.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      college: String(college).trim(),
      location: String(location).trim(),
      passoutYear: year,
      status: "waiting",
      resumeFileName: file.filename,
      resumeOriginalName: file.originalname || "resume.pdf",
    });
    res.status(201).json(doc.toObject());
  } catch (e) {
    if (req.file?.path) await unlinkSafe(req.file.path);
    next(e);
  }
}

async function listCandidates(req, res, next) {
  try {
    const filter = {};
    if (req.query.status && CANDIDATE_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    const list = await Candidate.find(filter).sort({ createdAt: -1 }).lean();
    res.json(list);
  } catch (e) {
    next(e);
  }
}

async function getCandidate(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid candidate id"));
    }
    const doc = await Candidate.findById(req.params.id).lean();
    if (!doc) return next(notFound());
    res.json(doc);
  } catch (e) {
    next(e);
  }
}

async function updateCandidate(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid candidate id"));
    }
    const raw = req.body;
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
      return next(badRequest("Expected a JSON object with Content-Type: application/json."));
    }
    const patch = {};
    if (raw.name !== undefined) {
      const t = String(raw.name).trim();
      if (t === "") return next(badRequest("name cannot be empty"));
      patch.name = t;
    }
    if (raw.email !== undefined) {
      const e = String(raw.email).trim().toLowerCase();
      if (e === "") return next(badRequest("email cannot be empty"));
      patch.email = e;
    }
    if (raw.college !== undefined) patch.college = String(raw.college).trim();
    if (raw.location !== undefined) patch.location = String(raw.location).trim();
    if (raw.passoutYear !== undefined) {
      const year = parsePassoutYear(raw.passoutYear);
      if (Number.isNaN(year) || year < 1970 || year > 2040) {
        return next(badRequest("passoutYear must be between 1970 and 2040."));
      }
      patch.passoutYear = year;
    }
    if (raw.status !== undefined) {
      if (!CANDIDATE_STATUSES.includes(raw.status)) {
        return next(
          badRequest(`status must be one of: ${CANDIDATE_STATUSES.join(", ")}`)
        );
      }
      patch.status = raw.status;
    }
    if (Object.keys(patch).length === 0) {
      const keys = Object.keys(raw);
      return next(
        badRequest(
          keys.length === 0
            ? "Body is empty. Send any of: name, email, college, location, passoutYear, status."
            : `No recognized fields. You sent: ${keys.join(", ")}.`
        )
      );
    }
    const doc = await Candidate.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    }).lean();
    if (!doc) return next(notFound());
    res.json(doc);
  } catch (e) {
    next(e);
  }
}

async function deleteCandidate(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid candidate id"));
    }
    const doc = await Candidate.findByIdAndDelete(req.params.id).lean();
    if (!doc) return next(notFound());
    await unlinkSafe(path.join(UPLOAD_ROOT, doc.resumeFileName));
    res.status(204).send();
  } catch (e) {
    next(e);
  }
}

async function downloadResume(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid candidate id"));
    }
    const doc = await Candidate.findById(req.params.id).lean();
    if (!doc) return next(notFound());
    const abs = path.join(UPLOAD_ROOT, doc.resumeFileName);
    try {
      await fs.access(abs);
    } catch {
      return next(badRequest("Resume file is missing on server."));
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(doc.resumeOriginalName)}"`
    );
    res.sendFile(abs);
  } catch (e) {
    next(e);
  }
}

async function replaceResume(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid candidate id"));
    }
    const file = req.file;
    if (!file) {
      return next(badRequest("resume PDF file is required (form field name: resume)."));
    }
    const doc = await Candidate.findById(req.params.id);
    if (!doc) {
      await unlinkSafe(file.path);
      return next(notFound());
    }
    const oldPath = path.join(UPLOAD_ROOT, doc.resumeFileName);
    doc.resumeFileName = file.filename;
    doc.resumeOriginalName = file.originalname || "resume.pdf";
    await doc.save();
    await unlinkSafe(oldPath);
    res.json(doc.toObject());
  } catch (e) {
    if (req.file?.path) await unlinkSafe(req.file.path);
    next(e);
  }
}

module.exports = {
  createCandidate,
  listCandidates,
  getCandidate,
  updateCandidate,
  deleteCandidate,
  downloadResume,
  replaceResume,
};
