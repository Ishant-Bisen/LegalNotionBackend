const COOKIE_NAME = "ln_admin_token";

function getJwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || String(s).length < 16) {
    throw new Error("JWT_SECRET must be set and at least 16 characters");
  }
  return s;
}

function cookieBaseOptions() {
  const secure = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
  const sameSite = process.env.COOKIE_SAMESITE || (secure ? "none" : "lax");
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
  };
}

function accessTokenCookieOptions() {
  const maxAgeMs = Number(process.env.JWT_COOKIE_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000;
  return { ...cookieBaseOptions(), maxAge: maxAgeMs };
}

function clearCookieOptions() {
  return { ...cookieBaseOptions(), maxAge: 0 };
}

module.exports = {
  COOKIE_NAME,
  getJwtSecret,
  accessTokenCookieOptions,
  clearCookieOptions,
};
