const express = require("express");
const { getAdminAnalytics, getAuditLogs, toggleDoctorVerification } = require("../controllers/adminController");
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, authorize("admin"));
router.get("/analytics", getAdminAnalytics);
router.get("/audit-logs", getAuditLogs);
router.patch("/doctors/:id/verify", toggleDoctorVerification);

module.exports = router;
