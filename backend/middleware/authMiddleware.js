const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Doctor = require("../models/Doctor");

const verifyJwt = (token) => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

/**
 * Verify JWT bearer token and attach the authenticated user to req.user.
 */
const protect = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Not authorized, token missing" });
    }

    const token = authHeader.split(" ")[1];
    try {
        const decoded = verifyJwt(token);
        const user = await User.findById(decoded.id);
        if (!user || user.isActive === false) {
            return res.status(401).json({ message: "Not authorized, user not found" });
        }
        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({ message: "Not authorized, invalid token" });
    }
};

/**
 * Restrict route access to specific user roles.
 */
const authorize = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({ message: "Forbidden: insufficient permissions" });
    }
    next();
};

/**
 * Ensure doctor callers have an admin-verified profile before accessing privileged staff routes.
 */
const requireVerifiedDoctor = async (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ message: "Not authorized, token missing" });
    }
    if (req.user.role !== "doctor") {
        return next();
    }
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor || doctor.isVerified === false) {
        return res.status(403).json({
            message: "Forbidden: doctor account is pending admin verification",
        });
    }
    req.doctorProfile = doctor;
    return next();
};

/**
 * Attach req.user when a valid bearer token is provided, without rejecting anonymous requests.
 */
const optionalProtect = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next();
    }
    const token = authHeader.split(" ")[1];
    try {
        const decoded = verifyJwt(token);
        const user = await User.findById(decoded.id);
        if (user && user.isActive !== false) {
            req.user = user;
        }
    } catch {
        // Ignore invalid optional tokens for public endpoints
    }
    next();
};

module.exports = { protect, authorize, requireVerifiedDoctor, optionalProtect, verifyJwt };
