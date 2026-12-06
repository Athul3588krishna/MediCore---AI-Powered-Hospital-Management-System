const express = require("express");
const { getDoctors, getDoctorById, updateDoctor } = require("../controllers/doctorController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", getDoctors);
router.get("/:id", getDoctorById);
router.put("/:id", protect, authorize("doctor", "admin"), updateDoctor);

module.exports = router;
