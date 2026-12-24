const express = require("express");
const {
    createLead,
    getLeads,
    updateLead,
    getFollowUps,
    createFollowUp,
    updateFollowUp,
    getFeedback,
    createFeedback,
    updateFeedback,
    getTickets,
    createTicket,
    replyToTicket,
    updateTicketStatus,
} = require("../controllers/crmController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");

const router = express.Router();

const leadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.LEAD_RATE_LIMIT_PER_15M || 30),
    message: "Too many inquiry submissions. Please try again later.",
});

// Public visitor inquiry / lead capture
router.post("/leads", leadLimiter, createLead);

// Protected CRM routes
router.use(protect);

router.get("/leads", authorize("admin"), getLeads);
router.patch("/leads/:id", authorize("admin"), updateLead);

router.get("/followups", getFollowUps);
router.post("/followups", authorize("admin", "doctor"), requireVerifiedDoctor, createFollowUp);
router.patch("/followups/:id", authorize("admin", "doctor"), requireVerifiedDoctor, updateFollowUp);

router.get("/feedback", getFeedback);
router.post("/feedback", createFeedback);
router.patch("/feedback/:id", authorize("admin"), updateFeedback);

router.get("/tickets", getTickets);
router.post("/tickets", createTicket);
router.post("/tickets/:id/reply", requireVerifiedDoctor, replyToTicket);
router.patch("/tickets/:id", authorize("admin", "doctor"), requireVerifiedDoctor, updateTicketStatus);

module.exports = router;
