const cors = require("cors");
const cookieParser = require("cookie-parser");
const express = require("express");
const mongoose = require("mongoose");
const authRoutes = require("./routes/authRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const blogRoutes = require("./routes/blogRoutes");
const candidateRoutes = require("./routes/candidateRoutes");

const app = express();

const corsOrigin = process.env.FRONTEND_ORIGIN;
app.use(
  cors({
    origin: corsOrigin && corsOrigin !== "*" ? corsOrigin : true,
    credentials: true,
  })
);
app.use(cookieParser());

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
  const lenient = lenientAuth || lenientReviews || lenientBlogs || lenientCandidates;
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

app.use("/api/auth", authRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/candidates", candidateRoutes);

app.use((err, _req, res, _next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "Resume file too large (max 10MB)." });
  }
  if (err.message && String(err.message).includes("Only PDF resumes")) {
    return res.status(400).json({ error: err.message });
  }
  const status = err.statusCode || 500;
  const message = err.message || "Internal Server Error";
  res.status(status).json({ error: message });
});

module.exports = { app };
