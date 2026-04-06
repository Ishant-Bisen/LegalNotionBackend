const express = require("express");
const {
  submitConsultation,
  listConsultations,
  getConsultation,
  deleteConsultation,
} = require("../controllers/consultationController");

const router = express.Router();

router.post("/", submitConsultation);
router.get("/", listConsultations);
router.get("/:id", getConsultation);
router.delete("/:id", deleteConsultation);

module.exports = router;
