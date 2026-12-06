const express = require("express");
const { getPatients, getPatientById, updatePatient } = require("../controllers/patientController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", protect, authorize("admin", "doctor"), getPatients);
router.get("/:id", protect, getPatientById);
router.put("/:id", protect, updatePatient);

module.exports = router;
