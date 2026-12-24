const express = require("express");
const {
    register,
    login,
    getMe,
    updateMe,
    issueWsTicket,
    forgotPassword,
    resetPassword,
    changePassword,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");

const router = express.Router();

const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT_PER_15M || 60),
    message: "Too many authentication attempts. Please try again shortly.",
});

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/forgot-password", authLimiter, forgotPassword);
router.post("/reset-password", authLimiter, resetPassword);
router.post("/ws-ticket", protect, issueWsTicket);
router.get("/me", protect, getMe);
router.put("/me", protect, updateMe);
router.put("/change-password", protect, authLimiter, changePassword);

module.exports = router;
