const express = require("express");
const {
    getPatients,
    getMyPatientProfile,
    updateMyPatientProfile,
    getPatientById,
    updatePatient,
} = require("../controllers/patientController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", protect, authorize("admin", "doctor"), requireVerifiedDoctor, getPatients);
router.get("/me", protect, authorize("patient"), getMyPatientProfile);
router.put("/me", protect, authorize("patient"), updateMyPatientProfile);
router.get("/:id", protect, getPatientById);
router.put("/:id", protect, updatePatient);

module.exports = router;
