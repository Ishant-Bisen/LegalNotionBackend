const mongoose = require("mongoose");

/**
 * Paths are relative to the `/api` mount (e.g. `/blogs`, `/auth/login`).
 */
function isPublicApiRoute(req) {
  if (req.method === "OPTIONS") return true;
  const m = req.method;
  const p = req.path || "";

  if (m === "POST" && p === "/auth/login") return true;
  if (m === "POST" && p === "/candidates") return true;

  if (m === "GET" && p === "/blogs") return true;
  if (m === "GET" && p.startsWith("/blogs/")) {
    const id = p.slice("/blogs/".length).split("/")[0];
    if (id && mongoose.isValidObjectId(id)) return true;
  }

  if (m === "POST" && p === "/reviews") return true;
  if (m === "GET" && (p === "/reviews/public" || p === "/reviews/public/stats")) return true;

  return false;
}

module.exports = { isPublicApiRoute };
