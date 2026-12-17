const express = require("express");
const {
    getDoctors,
    getMyDoctorProfile,
    getDoctorDashboard,
    getDoctorById,
    updateDoctor,
} = require("../controllers/doctorController");
const { protect, authorize, optionalProtect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", optionalProtect, getDoctors);
router.get("/me", protect, authorize("doctor"), getMyDoctorProfile);
router.get("/me/dashboard", protect, authorize("doctor"), getDoctorDashboard);
router.get("/:id", optionalProtect, getDoctorById);
router.put("/:id", protect, authorize("doctor", "admin"), updateDoctor);

module.exports = router;
