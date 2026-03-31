const express = require("express");
const { upload } = require("../config/resumeUpload");
const {
  createCandidate,
  listCandidates,
  getCandidate,
  updateCandidate,
  deleteCandidate,
  downloadResume,
  replaceResume,
} = require("../controllers/candidateController");

const router = express.Router();

router.post("/", upload.single("resume"), createCandidate);
router.get("/", listCandidates);
router.get("/:id/resume", downloadResume);
router.patch("/:id/resume", upload.single("resume"), replaceResume);
router.get("/:id", getCandidate);
router.patch("/:id", updateCandidate);
router.delete("/:id", deleteCandidate);

module.exports = router;
