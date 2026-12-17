const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");

const signToken = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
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
    const { name, email, password, role = "patient", phone, specialization, consultationFee } = req.body;

    if (!name || !String(name).trim() || !email || !password) {
        return res.status(400).json({ message: "Name, email, and password are required" });
    }
    if (String(password).length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
        return res.status(409).json({ message: "Email is already registered" });
    }

    // Prevent self-registration as admin
    const safeRole = role === "doctor" ? "doctor" : "patient";
    const user = await User.create({
        name: String(name).trim(),
        email: normalizedEmail,
        password,
        role: safeRole,
        phone,
    });

    let profile = null;
    if (safeRole === "patient") {
        profile = await Patient.create({ user: user._id });
    } else if (safeRole === "doctor") {
        profile = await Doctor.create({
            user: user._id,
            specialization: (specialization && String(specialization).trim()) || "General Medicine",
            consultationFee: consultationFee !== undefined ? Number(consultationFee) : 500,
            isVerified: false,
        });
    }

    const token = signToken(user._id);
    res.status(201).json({
        token,
        user: { id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone },
        profile,
    });
};

/**
 * Authenticate user, enforce optional portal RBAC, and return JWT.
 */
const login = async (req, res) => {
    const { email, password, portal } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user || !(await user.comparePassword(password))) {
        return res.status(401).json({ message: "Invalid email or password" });
    }

    if (portal === "doctor" && user.role !== "doctor") {
        return res.status(403).json({ message: "Access denied: this login portal is restricted to doctors only" });
    }
    if (portal === "main" && user.role === "doctor") {
        return res.status(403).json({ message: "Doctors must sign in via the Doctor Portal (/doctor/login)" });
    }

    const profile = await resolveLinkedProfile(user);
    const token = signToken(user._id);
    res.json({
        token,
        user: { id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone },
        profile,
    });
};

/**
 * Return the currently authenticated user and their linked role profile.
 */
const getMe = async (req, res) => {
    const profile = await resolveLinkedProfile(req.user);
    res.json({ user: req.user, profile });
};

/**
 * Update the authenticated user's basic account details.
 */
const updateMe = async (req, res) => {
    const { name, phone } = req.body;
    if (name !== undefined && String(name).trim()) {
        req.user.name = String(name).trim();
    }
    if (phone !== undefined) {
        req.user.phone = String(phone).trim();
    }
    await req.user.save();
    const profile = await resolveLinkedProfile(req.user);
    res.json({ user: req.user, profile });
};

module.exports = { register, login, getMe, updateMe };
