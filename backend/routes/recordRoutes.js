const express = require("express");
const { createRecord, getPatientRecords } = require("../controllers/recordController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.post("/", authorize("doctor", "admin"), createRecord);
router.get("/patient/:patientId", getPatientRecords);

module.exports = router;
