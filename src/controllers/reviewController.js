const mongoose = require("mongoose");
const { Review, REVIEW_STATES } = require("../models/Review");

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function notFound() {
  const err = new Error("Review not found");
  err.statusCode = 404;
  return err;
}

async function listReviews(req, res, next) {
  try {
    const filter = {};
    if (req.query.state && REVIEW_STATES.includes(req.query.state)) {
      filter.state = req.query.state;
    }
    const reviews = await Review.find(filter).sort({ date: -1 }).lean();
    res.json(reviews);
  } catch (e) {
    next(e);
  }
}

async function getReview(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const review = await Review.findById(req.params.id).lean();
    if (!review) return next(notFound());
    res.json(review);
  } catch (e) {
    next(e);
  }
}

async function createReview(req, res, next) {
  try {
    const { name, role, serviceUsed, date, ratings, state, content } = req.body;
    if (name == null || role == null || serviceUsed == null || ratings == null) {
      return next(badRequest("name, role, serviceUsed, and ratings are required"));
    }
    let effectiveState = state;
    if (!req.admin) {
      effectiveState = undefined;
    } else if (state != null && !REVIEW_STATES.includes(state)) {
      return next(badRequest(`state must be one of: ${REVIEW_STATES.join(", ")}`));
    }
    const doc = await Review.create({
      name,
      role,
      serviceUsed,
      date: date != null ? new Date(date) : undefined,
      ratings,
      state: effectiveState,
      content: content ?? "",
    });
    res.status(201).json(doc.toObject());
  } catch (e) {
    next(e);
  }
}

const PUBLIC_REVIEW_FIELDS =
  "name role serviceUsed date ratings content reply createdAt updatedAt";

async function listPublicReviews(req, res, next) {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const reviews = await Review.find({ state: "approved" })
      .select(PUBLIC_REVIEW_FIELDS)
      .sort({ date: -1 })
      .limit(limit)
      .lean();
    res.json(reviews);
  } catch (e) {
    next(e);
  }
}

async function getPublicReviewStats(req, res, next) {
  try {
    const approved = await Review.find({ state: "approved" }).select("ratings").lean();
    const count = approved.length;
    const sum = approved.reduce((s, r) => s + (Number(r.ratings) || 0), 0);
    const averageRating = count ? Math.round((sum / count) * 100) / 100 : 0;
    res.json({
      count,
      averageRating,
      sumOfRatings: sum,
    });
  } catch (e) {
    next(e);
  }
}

function pickReplyText(body) {
  if (body == null || typeof body !== "object") return undefined;
  const t = body.body ?? body.message ?? body.text;
  if (t == null) return undefined;
  const s = String(t).trim();
  return s === "" ? undefined : s;
}

function firstDefined(obj, keys) {
  for (const k of keys) {
    if (obj[k] !== undefined) return obj[k];
  }
  return undefined;
}

/** Maps common frontend / Postman key names onto schema fields. */
function buildReviewPatchFromBody(b) {
  const patch = {};
  const name = firstDefined(b, ["name", "reviewerName", "customerName", "fullName"]);
  if (name !== undefined) patch.name = name;
  const role = firstDefined(b, ["role", "reviewerRole", "jobTitle"]);
  if (role !== undefined) patch.role = role;
  const serviceUsed = firstDefined(b, ["serviceUsed", "service", "serviceName"]);
  if (serviceUsed !== undefined) patch.serviceUsed = serviceUsed;
  const date = firstDefined(b, ["date", "reviewDate"]);
  if (date !== undefined) patch.date = new Date(date);
  const ratings = firstDefined(b, ["ratings", "rating", "stars"]);
  if (ratings !== undefined) patch.ratings = Number(ratings);
  let content = firstDefined(b, ["content", "reviewText", "comment", "text", "message"]);
  const bodyStr = b.body;
  if (content === undefined && typeof bodyStr === "string" && bodyStr.trim() !== "") {
    content = bodyStr;
  }
  if (content !== undefined) patch.content = content;
  const state = firstDefined(b, ["state", "status"]);
  if (state !== undefined) patch.state = state;
  return patch;
}

async function updateReview(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const raw = req.body;
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
      return next(
        badRequest(
          "Expected a JSON object. In Postman: Body → raw → JSON, and Header Content-Type: application/json."
        )
      );
    }
    const patch = buildReviewPatchFromBody(raw);
    if (patch.state !== undefined && !REVIEW_STATES.includes(patch.state)) {
      return next(badRequest(`state must be one of: ${REVIEW_STATES.join(", ")}`));
    }
    if (Object.keys(patch).length === 0) {
      const keys = Object.keys(raw);
      return next(
        badRequest(
          keys.length === 0
            ? "Body is empty. Send JSON like {\"state\":\"approved\"} or {\"content\":\"...\"} with Content-Type: application/json."
            : `No recognized fields. You sent: ${keys.join(", ")}. Use name, role, serviceUsed, date, ratings (or rating), state (or status), content (or comment/text/message), or string body for review text.`
        )
      );
    }
    const review = await Review.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    }).lean();
    if (!review) return next(notFound());
    res.json(review);
  } catch (e) {
    next(e);
  }
}

async function deleteReview(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const deleted = await Review.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return next(notFound());
    res.status(204).send();
  } catch (e) {
    next(e);
  }
}

async function addReply(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const text = pickReplyText(req.body);
    if (text == null) {
      return next(
        badRequest('Reply text is required in JSON as "body", "message", or "text".')
      );
    }
    const review = await Review.findById(req.params.id);
    if (!review) return next(notFound());
    if (review.reply && review.reply.body) {
      return next(badRequest("Reply already exists; use PATCH to update"));
    }
    review.reply = { body: text };
    await review.save();
    res.status(201).json(review.toObject());
  } catch (e) {
    next(e);
  }
}

async function updateReply(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const text = pickReplyText(req.body);
    if (text == null) {
      return next(
        badRequest('Reply text is required in JSON as "body", "message", or "text".')
      );
    }
    const existing = await Review.findById(req.params.id).select("reply").lean();
    if (!existing) return next(notFound());
    if (!existing.reply || !existing.reply.body) {
      return next(badRequest("No reply exists to update; use POST .../reply to add one."));
    }
    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { $set: { "reply.body": text, "reply.updatedAt": new Date() } },
      { new: true, runValidators: true }
    ).lean();
    if (!review) return next(notFound());
    res.json(review);
  } catch (e) {
    next(e);
  }
}

async function deleteReply(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid review id"));
    }
    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { $unset: { reply: 1 } },
      { new: true }
    ).lean();
    if (!review) return next(notFound());
    res.json(review);
  } catch (e) {
    next(e);
  }
}

module.exports = {
  listReviews,
  getReview,
  createReview,
  listPublicReviews,
  getPublicReviewStats,
  updateReview,
  deleteReview,
  addReply,
  updateReply,
  deleteReply,
};
