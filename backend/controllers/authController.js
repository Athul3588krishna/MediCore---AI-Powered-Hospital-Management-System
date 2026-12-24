const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const { createWsTicket } = require("../utils/realtimeHub");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const serializeUser = (user) => ({
    id: user._id || user.id,
    _id: user._id || user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
});

const signToken = (user) =>
    jwt.sign({ id: user._id || user.id, role: user.role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
        algorithm: "HS256",
    });

const resolveLinkedProfile = async (user) => {
    if (user.role === "patient") {
        return Patient.findOne({ user: user._id });
    }
    if (user.role === "doctor") {
        return Doctor.findOne({ user: user._id });
    }
    return null;
};

/**
 * Register a new user and create a corresponding Patient or Doctor profile.
 */
const register = async (req, res) => {
    const { name, email, password, role = "patient", phone, specialization, licenseNumber, consultationFee } = req.body;

    if (!name || !String(name).trim() || !email || !password) {
        return res.status(400).json({ message: "Name, email, and password are required" });
    }
    const cleanName = String(name).trim();
    if (cleanName.length > 120) {
        return res.status(400).json({ message: "Name must be 120 characters or fewer" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
        return res.status(400).json({ message: "Please enter a valid email address" });
    }
    if (String(password).length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    // Prevent self-registration as admin
    const safeRole = role === "doctor" ? "doctor" : "patient";
    const fee = consultationFee !== undefined && consultationFee !== "" ? Number(consultationFee) : 500;
    if (safeRole === "doctor" && (!Number.isFinite(fee) || fee < 0 || fee > 100000)) {
        return res.status(400).json({ message: "Consultation fee must be a valid non-negative number" });
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
        return res.status(409).json({ message: "Email is already registered" });
    }

    const user = await User.create({
        name: cleanName,
        email: normalizedEmail,
        password,
        role: safeRole,
        phone: phone ? String(phone).trim().slice(0, 30) : undefined,
    });

    let profile = null;
    try {
        if (safeRole === "patient") {
            profile = await Patient.create({ user: user._id });
        } else if (safeRole === "doctor") {
            profile = await Doctor.create({
                user: user._id,
                specialization: (specialization && String(specialization).trim().slice(0, 100)) || "General Medicine",
                licenseNumber: licenseNumber ? String(licenseNumber).trim().slice(0, 60) : undefined,
                consultationFee: fee,
                isVerified: false,
            });
        }
    } catch (error) {
        // Avoid orphaned User records if profile creation fails
        if (typeof User.deleteOne === "function") {
            await User.deleteOne({ _id: user._id }).catch(() => {});
        }
        throw error;
    }

    const token = signToken(user);
    res.status(201).json({
        token,
        user: serializeUser(user),
        profile,
    });
};

/**
 * Authenticate user, enforce portal RBAC, and return JWT.
 */
const login = async (req, res) => {
    const { email, password, portal } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }
    if (portal !== undefined && portal !== "main" && portal !== "doctor") {
        return res.status(400).json({ message: "Invalid login portal specified" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user || user.isActive === false || !(await user.comparePassword(password))) {
        return res.status(401).json({ message: "Invalid email or password" });
    }

    if (portal === "doctor" && user.role !== "doctor") {
        return res.status(403).json({ message: "Access denied: this login portal is restricted to doctors only" });
    }
    if (portal === "main" && user.role === "doctor") {
        return res.status(403).json({ message: "Doctors must sign in via the Doctor Portal (/doctor/login)" });
    }

    const profile = await resolveLinkedProfile(user);
    const token = signToken(user);
    res.json({
        token,
        user: serializeUser(user),
        profile,
    });
};

/**
 * Return the currently authenticated user and their linked role profile.
 */
const getMe = async (req, res) => {
    const profile = await resolveLinkedProfile(req.user);
    res.json({ user: serializeUser(req.user), profile });
};

/**
 * Update the authenticated user's basic account details.
 */
const updateMe = async (req, res) => {
    const { name, phone } = req.body;
    if (name !== undefined && String(name).trim()) {
        req.user.name = String(name).trim().slice(0, 120);
    }
    if (phone !== undefined) {
        req.user.phone = String(phone).trim().slice(0, 30);
    }
    await req.user.save();
    const profile = await resolveLinkedProfile(req.user);
    res.json({ user: serializeUser(req.user), profile });
};

/**
 * Issue a short-lived single-use opaque ticket for authenticating /ws upgrades.
 */
const issueWsTicket = async (req, res) => {
    const ticketInfo = createWsTicket(req.user);
    res.json(ticketInfo);
};

/**
 * Generate a hashed single-use password reset token (15-minute expiry).
 * Always responds generically to prevent user enumeration; includes demo reset link only outside production.
 */
const forgotPassword = async (req, res) => {
    const rawEmail = String(req.body?.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(rawEmail)) {
        return res.status(400).json({ message: "Please enter a valid email address" });
    }

    const genericMessage = "If an account exists for that email, a password reset link has been generated.";
    const user = await User.findOne({ email: rawEmail });
    if (!user || user.isActive === false) {
        return res.json({ message: genericMessage });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    user.resetPasswordTokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
    user.resetPasswordExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const payload = { message: genericMessage };
    if (process.env.NODE_ENV !== "production") {
        payload.demoResetToken = resetToken;
        payload.demoResetUrl = `/reset-password?token=${encodeURIComponent(resetToken)}`;
    }
    return res.json(payload);
};

/**
 * Reset a user's password using a valid unexpired reset token.
 */
const resetPassword = async (req, res) => {
    const rawToken = String(req.body?.token || "").trim();
    const newPassword = String(req.body?.password || "");

    if (!rawToken || rawToken.length < 16) {
        return res.status(400).json({ message: "Invalid or missing password reset token" });
    }
    if (newPassword.length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters" });
    }

    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const user = await User.findOne({
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: new Date() },
    }).select("+resetPasswordTokenHash +resetPasswordExpiresAt");

    if (!user) {
        return res.status(400).json({ message: "Reset link is invalid or has expired. Please request a new one." });
    }

    user.password = newPassword;
    user.resetPasswordTokenHash = undefined;
    user.resetPasswordExpiresAt = undefined;
    await user.save();

    return res.json({
        message: "Password updated successfully. You can now sign in with your new password.",
        role: user.role,
    });
};

/**
 * Change password for an authenticated user after verifying their current password.
 */
const changePassword = async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current password and new password are required" });
    }
    if (newPassword.length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters" });
    }

    const user = await User.findById(req.user._id).select("+password");
    if (!user || !(await user.comparePassword(currentPassword))) {
        return res.status(401).json({ message: "Current password is incorrect" });
    }

    user.password = newPassword;
    await user.save();
    res.json({ message: "Password updated successfully." });
};

module.exports = {
    register,
    login,
    getMe,
    updateMe,
    issueWsTicket,
    forgotPassword,
    resetPassword,
    changePassword,
};
