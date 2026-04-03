const mongoose = require("mongoose");

/** Under `app.use("/api", ...)`, path is usually `/reviews` (not `/api/reviews`). Normalize slashes. */
function mountedApiPath(req) {
  let p = typeof req.path === "string" ? req.path : "";
  if (p.startsWith("/api/")) p = p.slice(4);
  else if (p === "/api") p = "/";
  while (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p || "/";
}

/**
 * Paths are relative to the `/api` mount (e.g. `/blogs`, `/auth/login`).
 */
function isPublicApiRoute(req) {
  if (req.method === "OPTIONS") return true;
  const m = req.method;
  const p = mountedApiPath(req);

  if (m === "POST" && p === "/auth/login") return true;
  if (m === "POST" && p === "/candidates") return true;
  if (m === "POST" && p === "/consultations") return true;

  if (m === "GET" && p === "/blogs") return true;
  if (m === "GET" && p.startsWith("/blogs/")) {
    const id = p.slice("/blogs/".length).split("/")[0];
    if (id && mongoose.isValidObjectId(id)) return true;
  }

  if (m === "POST" && p === "/reviews") return true;
  if (m === "GET" && (p === "/reviews/public" || p === "/reviews/public/stats")) return true;
  /** Client site: list / detail approved reviews without admin session */
  if (m === "GET" && p === "/reviews") return true;
  if (m === "GET" && p.startsWith("/reviews/")) {
    const first = p.slice("/reviews/".length).split("/")[0];
    if (first && mongoose.isValidObjectId(first)) return true;
  }

  return false;
}

module.exports = { isPublicApiRoute };
