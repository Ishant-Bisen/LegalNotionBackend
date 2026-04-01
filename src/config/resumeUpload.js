const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { isR2 } = require("../services/storage");

const UPLOAD_ROOT = path.join(__dirname, "..", "..", "uploads", "resumes");
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_ROOT),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || ".pdf";
    const safe = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}${ext.toLowerCase()}`;
    cb(null, safe);
  },
});

const upload = multer({
  storage: isR2 ? multer.memoryStorage() : diskStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || "").toLowerCase();
    const nameOk = lower.endsWith(".pdf");
    const mimeOk =
      file.mimetype === "application/pdf" ||
      file.mimetype === "application/x-pdf";
    const octetOk = file.mimetype === "application/octet-stream" && nameOk;
    if (!nameOk || (!mimeOk && !octetOk)) {
      return cb(
        new Error("Only PDF resumes are allowed (filename must end with .pdf).")
      );
    }
    cb(null, true);
  },
});

module.exports = { upload, UPLOAD_ROOT };
