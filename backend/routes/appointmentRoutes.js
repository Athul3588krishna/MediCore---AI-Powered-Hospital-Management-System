const express = require("express");
const {
    getAvailableSlots,
    getLiveQueue,
    createAppointment,
    getAppointments,
    updateAppointmentStatus,
    rescheduleAppointment,
    completeConsultation,
} = require("../controllers/appointmentController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.get("/slots", getAvailableSlots);
router.get("/queue", getLiveQueue);
router.post("/", createAppointment);
router.get("/", getAppointments);
router.patch("/:id", updateAppointmentStatus);
router.patch("/:id/reschedule", rescheduleAppointment);
router.post("/:id/complete-consultation", authorize("doctor"), requireVerifiedDoctor, completeConsultation);

module.exports = router;
