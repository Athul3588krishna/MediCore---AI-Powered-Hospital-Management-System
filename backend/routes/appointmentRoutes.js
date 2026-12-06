const express = require("express");
const { createAppointment, getAppointments, updateAppointmentStatus } = require("../controllers/appointmentController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.post("/", createAppointment);
router.get("/", getAppointments);
router.patch("/:id", updateAppointmentStatus);

module.exports = router;
