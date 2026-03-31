const mongoose = require("mongoose");

const CANDIDATE_STATUSES = ["accepted", "rejected", "waiting"];

const candidateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    college: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    passoutYear: { type: Number, required: true, min: 1970, max: 2040 },
    status: {
      type: String,
      enum: CANDIDATE_STATUSES,
      default: "waiting",
    },
    /** Stored filename under uploads/resumes/ */
    resumeFileName: { type: String, required: true },
    /** Original upload filename for downloads */
    resumeOriginalName: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = {
  Candidate: mongoose.model("Candidate", candidateSchema),
  CANDIDATE_STATUSES,
};
