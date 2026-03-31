const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Admin } = require("../models/Admin");
const {
  COOKIE_NAME,
  getJwtSecret,
  accessTokenCookieOptions,
  clearCookieOptions,
} = require("../config/authCookies");

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function publicAdmin(admin) {
  return { id: String(admin._id), email: admin.email };
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (email == null || String(email).trim() === "" || password == null || password === "") {
      return next(badRequest("email and password are required"));
    }
    const normalized = String(email).trim().toLowerCase();
    const admin = await Admin.findOne({ email: normalized }).select("+passwordHash");
    if (!admin) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const match = await bcrypt.compare(String(password), admin.passwordHash);
    if (!match) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const expiresIn = process.env.JWT_EXPIRES_IN || "7d";
    const token = jwt.sign(
      { sub: String(admin._id), email: admin.email },
      getJwtSecret(),
      { expiresIn }
    );
    res.cookie(COOKIE_NAME, token, accessTokenCookieOptions());
    res.json({ admin: publicAdmin(admin) });
  } catch (e) {
    if (e.message && e.message.includes("JWT_SECRET")) {
      return res.status(500).json({ error: "Server auth is not configured (JWT_SECRET)." });
    }
    next(e);
  }
}

function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, clearCookieOptions());
  res.json({ ok: true });
}

async function me(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    const auth = req.headers.authorization;
    let bearer;
    if (!token && auth?.startsWith("Bearer ")) {
      bearer = auth.slice(7).trim();
    }
    const raw = token || bearer;
    if (!raw) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    const payload = jwt.verify(raw, getJwtSecret());
    const admin = await Admin.findById(payload.sub).select("email").lean();
    if (!admin) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    res.json({ admin: { id: String(admin._id), email: admin.email } });
  } catch (e) {
    if (e.message && e.message.includes("JWT_SECRET")) {
      return res.status(500).json({ error: "Server auth is not configured (JWT_SECRET)." });
    }
    return res.status(401).json({ error: "Invalid or expired session" });
  }
}

module.exports = { login, logout, me };
