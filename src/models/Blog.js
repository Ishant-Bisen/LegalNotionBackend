const mongoose = require("mongoose");

const BLOG_STATUSES = ["draft", "published", "archived"];

const blogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    summary: { type: String, trim: true, default: "" },
    /** Rich HTML from the editor */
    content: { type: String, default: "" },
    /** Tag / category strings */
    labels: [{ type: String, trim: true }],
    /** Data URL or remote URL string */
    coverImage: { type: String, default: "" },
    /** Estimated minutes to read */
    timeToRead: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: BLOG_STATUSES,
      default: "draft",
    },
  },
  { timestamps: true }
);

module.exports = {
  Blog: mongoose.model("Blog", blogSchema),
  BLOG_STATUSES,
};
