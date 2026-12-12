const express = require("express");
const {
    getDoctors,
    getMyDoctorProfile,
    getDoctorDashboard,
    getDoctorById,
    updateDoctor,
} = require("../controllers/doctorController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", getDoctors);
router.get("/me", protect, authorize("doctor"), getMyDoctorProfile);
router.get("/me/dashboard", protect, authorize("doctor"), getDoctorDashboard);
router.get("/:id", getDoctorById);
router.put("/:id", protect, authorize("doctor", "admin"), updateDoctor);

module.exports = router;
