const cors = require("cors");
const cookieParser = require("cookie-parser");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");
const authRoutes = require("./routes/authRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const blogRoutes = require("./routes/blogRoutes");
const candidateRoutes = require("./routes/candidateRoutes");
const consultationRoutes = require("./routes/consultationRoutes");
const { consultationEnvDiagnosticsHandler } = require("./routes/consultationEnvDiagnostics");
const { requireAdmin, optionalAdmin } = require("./middleware/requireAdmin");
const { isPublicApiRoute } = require("./middleware/publicApiRoutes");

const app = express();

/** Credentialed CORS: comma-separated origins, or empty / unset to reflect the request origin (local dev). */
function corsStaticOption(raw) {
  if (raw == null || String(raw).trim() === "" || raw === "*") {
    return true;
  }
  const parts = String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return true;
  if (parts.length === 1) return parts[0];
  return parts;
}

function isLocalDevOrigin(origin) {
  if (!origin) return false;
  try {
    const h = new URL(origin).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

/**
 * Allows http://localhost:* and http://127.0.0.1:* when NODE_ENV !== production, or when
 * CORS_ALLOW_LOCALHOST=true (e.g. local SPA against a prod-like FRONTEND_ORIGIN list).
 */
function createCorsOriginVerifier() {
  const staticOpt = corsStaticOption(process.env.FRONTEND_ORIGIN);
  const mergeLocal =
    process.env.NODE_ENV !== "production" ||
    String(process.env.CORS_ALLOW_LOCALHOST || "").toLowerCase() === "true";

  return (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }
    if (mergeLocal && isLocalDevOrigin(origin)) {
      return callback(null, true);
    }
    if (staticOpt === true) {
      return callback(null, true);
    }
    if (typeof staticOpt === "string") {
      return callback(null, origin === staticOpt);
    }
    if (Array.isArray(staticOpt)) {
      return callback(null, staticOpt.includes(origin));
    }
    return callback(null, false);
  };
}

app.use(
  cors({
    origin: createCorsOriginVerifier(),
    credentials: true,
  })
);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cookieParser());
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_MAX || 500),
    standardHeaders: true,
    legacyHeaders: false,
  })
);

/**
 * JSON parsing. Blog POST/PATCH use a larger limit (HTML + base64 cover images).
 * Lenient parsing for review/blog mutations when Content-Type is missing/wrong.
 */
app.use((req, res, next) => {
  const path = typeof req.path === "string" ? req.path : "";
  const mutating = ["POST", "PATCH", "PUT"].includes(req.method);
  const lenientAuth = path.startsWith("/api/auth") && mutating;
  const lenientReviews = path.startsWith("/api/reviews") && mutating;
  const lenientBlogs = path.startsWith("/api/blogs") && mutating;
  /** Only JSON PATCH /api/candidates/:id — not multipart POST create or PATCH resume. */
  const lenientCandidates =
    path.startsWith("/api/candidates") &&
    req.method === "PATCH" &&
    !/\/[^/]+\/resume\/?$/.test(path);
  const lenientConsultations =
    path.startsWith("/api/consultations") && req.method === "POST";
  const lenient =
    lenientAuth || lenientReviews || lenientBlogs || lenientCandidates || lenientConsultations;
  const limit = path.startsWith("/api/blogs") && mutating ? "15mb" : "1mb";
  express.json({
    limit,
    ...(lenient ? { type: () => true } : {}),
  })(req, res, next);
});

app.get("/health", async (_req, res) => {
  try {
    const c = mongoose.connection;
    if (c.readyState !== 1) {
      return res.status(503).json({
        ok: false,
        mongo: { connected: false, readyState: c.readyState },
      });
    }
    await c.db.admin().command({ ping: 1 });
    const uri = process.env.MONGODB_URI || "";
    res.json({
      ok: true,
      mongo: {
        connected: true,
        host: c.host,
        database: c.name,
        ping: "ok",
        usesAtlasSrv: uri.startsWith("mongodb+srv://"),
      },
    });
  } catch (err) {
    res.status(503).json({ ok: false, mongo: { connected: false, error: err.message } });
  }
});

app.get("/health/consultation-email-env", consultationEnvDiagnosticsHandler);

app.use("/api", optionalAdmin);
app.use("/api", (req, res, next) => {
  if (isPublicApiRoute(req)) return next();
  return requireAdmin(req, res, next);
});
app.use("/api/auth", authRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/candidates", candidateRoutes);
app.use("/api/consultations", consultationRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not Found" });
});

app.use((err, _req, res, _next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "Resume file too large (max 10MB)." });
  }
  if (err.message && String(err.message).includes("Only PDF resumes")) {
    return res.status(400).json({ error: err.message });
  }
  const status = err.statusCode || 500;
  const message = status >= 500 ? "Internal Server Error" : err.message || "Request failed";
  res.status(status).json({ error: message, message });
});

module.exports = { app };
