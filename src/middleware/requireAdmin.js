const jwt = require("jsonwebtoken");
const { Admin } = require("../models/Admin");
const { COOKIE_NAME, getJwtSecret } = require("../config/authCookies");

function unauthorized(res, message = "Unauthorized") {
  res.status(401).json({ error: message });
}

function readToken(req) {
  let token = req.cookies?.[COOKIE_NAME];
  const auth = req.headers.authorization;
  if (!token && auth?.startsWith("Bearer ")) {
    token = auth.slice(7).trim();
  }
  return token || null;
}

/**
 * If a valid admin JWT is present, sets req.admin = { id, email }.
 * Otherwise continues without setting req.admin (no 401).
 */
async function optionalAdmin(req, res, next) {
  try {
    const token = readToken(req);
    if (!token) return next();
    const payload = jwt.verify(token, getJwtSecret());
    const id = payload.sub;
    if (!id) return next();
    const admin = await Admin.findById(id).select("email").lean();
    if (!admin) return next();
    req.admin = { id: String(admin._id), email: admin.email };
    next();
  } catch {
    next();
  }
}

/**
 * Verifies JWT from httpOnly cookie (or Authorization: Bearer as fallback).
 * Sets req.admin = { id, email }.
 */
async function requireAdmin(req, res, next) {
  try {
    if (req.admin) {
      return next();
    }
    const token = readToken(req);
    if (!token) {
      return unauthorized(res);
    }
    const payload = jwt.verify(token, getJwtSecret());
    const id = payload.sub;
    if (!id) {
      return unauthorized(res);
    }
    const admin = await Admin.findById(id).select("email").lean();
    if (!admin) {
      return unauthorized(res);
    }
    req.admin = { id: String(admin._id), email: admin.email };
    next();
  } catch {
    return unauthorized(res, "Invalid or expired session");
  }
}

module.exports = { requireAdmin, optionalAdmin };
