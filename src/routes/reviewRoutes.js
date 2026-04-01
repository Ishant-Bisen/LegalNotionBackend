const express = require("express");
const {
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
} = require("../controllers/reviewController");

const router = express.Router();

router.get("/public/stats", getPublicReviewStats);
router.get("/public", listPublicReviews);
router.get("/", listReviews);
router.post("/", createReview);

router.post("/:id/reply", addReply);
router.patch("/:id/reply", updateReply);
router.delete("/:id/reply", deleteReply);

router.get("/:id", getReview);
router.patch("/:id", updateReview);
router.delete("/:id", deleteReview);

module.exports = router;
