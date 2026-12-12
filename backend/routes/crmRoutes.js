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
const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

// Public visitor inquiry / lead capture
router.post("/leads", createLead);

// Protected CRM routes
router.use(protect);

router.get("/leads", authorize("admin", "doctor"), getLeads);
router.patch("/leads/:id", authorize("admin", "doctor"), updateLead);

router.get("/followups", getFollowUps);
router.post("/followups", authorize("admin", "doctor"), createFollowUp);
router.patch("/followups/:id", authorize("admin", "doctor"), updateFollowUp);

router.get("/feedback", getFeedback);
router.post("/feedback", createFeedback);
router.patch("/feedback/:id", authorize("admin"), updateFeedback);

router.get("/tickets", getTickets);
router.post("/tickets", createTicket);
router.post("/tickets/:id/reply", replyToTicket);
router.patch("/tickets/:id", authorize("admin", "doctor"), updateTicketStatus);

module.exports = router;
