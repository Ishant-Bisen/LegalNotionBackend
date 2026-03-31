const mongoose = require("mongoose");

const REVIEW_STATES = ["needs_action", "approved", "discarded"];

const replySchema = new mongoose.Schema(
  {
    body: { type: String, required: true, trim: true },
  },
  { _id: false, timestamps: { createdAt: "repliedAt", updatedAt: "updatedAt" } }
);

const reviewSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true },
    serviceUsed: { type: String, required: true, trim: true },
    date: { type: Date, default: Date.now },
    ratings: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    state: {
      type: String,
      enum: REVIEW_STATES,
      default: "needs_action",
    },
    content: { type: String, trim: true, default: "" },
    reply: { type: replySchema, default: undefined },
  },
  { timestamps: true }
);

module.exports = {
  Review: mongoose.model("Review", reviewSchema),
  REVIEW_STATES,
};
