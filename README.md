# LegalNotion Backend (Production Notes)

Express + MongoDB backend with:
- JWT auth (cookie + bearer token support)
- Protected `/api/*` routes (except login)
- Resume upload support (local disk or R2-compatible object storage)
- Ready for Render/Railway deployment

## 1) Auth Model

- `POST /api/auth/login` is the only public API route.
- On successful login, server returns:
  - `admin`
  - `token` (JWT string)
  - and sets `ln_admin_token` httpOnly cookie.
- All other `/api/*` routes require authentication:
  - cookie: `ln_admin_token`, or
  - header: `Authorization: Bearer <token>`.

## 2) Security / Middlewares

Enabled globally:
- `cors` with credentials support
- `helmet`
- `cookie-parser`
- `express-rate-limit`
- centralized JSON error responses

## 3) Environment Variables

See `.env.example`. Key values:

- `MONGODB_URI` (required)
- `JWT_SECRET` (required, 16+ chars)
- `FRONTEND_ORIGIN` (recommended)
- `PORT` (optional, default 3000)

Auth/cookie options:
- `COOKIE_SECURE=true` for HTTPS
- `COOKIE_SAMESITE=none` for cross-site cookie usage
- `JWT_EXPIRES_IN`, `JWT_COOKIE_MAX_AGE_MS` optional

Rate-limit:
- `RATE_LIMIT_MAX` (default 500 requests / 15 min / IP)

Object storage (R2/S3 API):
- `STORAGE_BACKEND=r2`
- `R2_ENDPOINT`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`
- `R2_PUBLIC_BASE_URL` (optional, for public URLs)

## 4) Local Run

```bash
npm install
npm run dev
```

Health:

`GET /health`

## 5) Create Admin

```bash
npm run create-admin -- admin@example.com "StrongPassword123!"
```

## 6) Route Protection Summary

Public:
- `POST /api/auth/login`
- `GET /health`

Protected:
- all other `/api/*` endpoints (blogs, reviews, candidates, auth/me, auth/logout, etc.)

## 7) R2 Usage Strategy (PDF + Images)

Current implementation:
- Resume PDFs can use object storage when `STORAGE_BACKEND=r2`.
- Candidate metadata remains in MongoDB.

Recommended frontend flow for images:
1. Upload image to R2 (direct upload flow or backend upload endpoint).
2. Save returned object URL/key into MongoDB (e.g. blog `coverImage` field).

This keeps MongoDB for metadata and R2 for file blobs.

## 8) Deploy to Render / Railway

Both platforms:
- Build command: `npm install`
- Start command: `npm start`
- Add all required env vars in dashboard.

After deploy:
1. Verify `GET /health`
2. Run `create-admin` against production DB
3. Test login + one protected endpoint

## 9) Error Response Shape

All API errors return JSON:

```json
{ "error": "message" }
```

Includes:
- validation errors (400)
- unauthorized (401)
- not found (404)
- internal errors (500)

