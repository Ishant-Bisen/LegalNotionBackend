const mongoose = require("mongoose");
const { Blog, BLOG_STATUSES } = require("../models/Blog");

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function notFound() {
  const err = new Error("Blog post not found");
  err.statusCode = 404;
  return err;
}

function normalizeLabels(value) {
  if (value === undefined) return undefined;
  if (value === null) return [];
  if (Array.isArray(value)) return value.map((x) => String(x).trim()).filter(Boolean);
  if (typeof value === "string" && value.trim() !== "") return [value.trim()];
  return undefined;
}

async function listBlogs(req, res, next) {
  try {
    const filter = {};
    if (req.admin) {
      if (req.query.status && BLOG_STATUSES.includes(req.query.status)) {
        filter.status = req.query.status;
      }
    } else {
      filter.status = "published";
    }
    const blogs = await Blog.find(filter).sort({ updatedAt: -1 }).lean();
    res.json(blogs);
  } catch (e) {
    next(e);
  }
}

async function getBlog(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid blog id"));
    }
    const blog = await Blog.findById(req.params.id).lean();
    if (!blog) return next(notFound());
    if (!req.admin && blog.status !== "published") {
      return next(notFound());
    }
    res.json(blog);
  } catch (e) {
    next(e);
  }
}

async function createBlog(req, res, next) {
  try {
    const { title, summary, content, labels, coverImage, timeToRead, status } = req.body;
    if (title == null || String(title).trim() === "") {
      return next(badRequest("title is required"));
    }
    if (status != null && !BLOG_STATUSES.includes(status)) {
      return next(badRequest(`status must be one of: ${BLOG_STATUSES.join(", ")}`));
    }
    const normalized = normalizeLabels(labels);
    if (labels !== undefined && normalized === undefined) {
      return next(badRequest("labels must be an array of strings or a single string"));
    }
    let ttr = 0;
    if (timeToRead != null) {
      const n = Number(timeToRead);
      ttr = Number.isFinite(n) ? Math.max(0, n) : 0;
    }
    const doc = await Blog.create({
      title: String(title).trim(),
      summary: summary != null ? String(summary) : "",
      content: content != null ? String(content) : "",
      labels: normalized ?? [],
      coverImage: coverImage != null ? String(coverImage) : "",
      timeToRead: ttr,
      status,
    });
    res.status(201).json(doc.toObject());
  } catch (e) {
    next(e);
  }
}

async function updateBlog(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid blog id"));
    }
    const raw = req.body;
    if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
      return next(
        badRequest(
          "Expected a JSON object. Use Content-Type: application/json and a raw JSON body."
        )
      );
    }
    const patch = {};
    if (raw.title !== undefined) {
      const t = String(raw.title).trim();
      if (t === "") return next(badRequest("title cannot be empty"));
      patch.title = t;
    }
    if (raw.summary !== undefined) patch.summary = String(raw.summary);
    if (raw.content !== undefined) patch.content = String(raw.content);
    if (raw.coverImage !== undefined) patch.coverImage = String(raw.coverImage);
    if (raw.timeToRead !== undefined) {
      const n = Number(raw.timeToRead);
      patch.timeToRead = Number.isFinite(n) ? Math.max(0, n) : 0;
    }
    if (raw.labels !== undefined) {
      const normalized = normalizeLabels(raw.labels);
      if (normalized === undefined) {
        return next(badRequest("labels must be an array of strings or a single string"));
      }
      patch.labels = normalized;
    }
    if (raw.status !== undefined) {
      if (!BLOG_STATUSES.includes(raw.status)) {
        return next(badRequest(`status must be one of: ${BLOG_STATUSES.join(", ")}`));
      }
      patch.status = raw.status;
    }
    if (Object.keys(patch).length === 0) {
      const keys = Object.keys(raw);
      return next(
        badRequest(
          keys.length === 0
            ? "Body is empty. Send at least one of: title, summary, content, labels, coverImage, timeToRead, status."
            : `No updatable fields recognized. You sent: ${keys.join(", ")}.`
        )
      );
    }
    const blog = await Blog.findByIdAndUpdate(req.params.id, patch, {
      new: true,
      runValidators: true,
    }).lean();
    if (!blog) return next(notFound());
    res.json(blog);
  } catch (e) {
    next(e);
  }
}

async function deleteBlog(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(badRequest("Invalid blog id"));
    }
    const deleted = await Blog.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return next(notFound());
    res.status(204).send();
  } catch (e) {
    next(e);
  }
}

module.exports = {
  listBlogs,
  getBlog,
  createBlog,
  updateBlog,
  deleteBlog,
};
