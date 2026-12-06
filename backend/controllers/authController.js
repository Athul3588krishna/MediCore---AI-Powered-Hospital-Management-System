const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");

const signToken = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    });

/**
 * Register a new user and create a corresponding Patient profile by default.
 */
const register = async (req, res) => {
    const { name, email, password, role = "patient", phone, specialization, consultationFee } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
        return res.status(409).json({ message: "Email is already registered" });
    }

    // Prevent self-registration as admin
    const safeRole = role === "doctor" ? "doctor" : "patient";
    const user = await User.create({ name, email, password, role: safeRole, phone });

    if (safeRole === "patient") {
        await Patient.create({ user: user._id });
    } else if (safeRole === "doctor") {
        await Doctor.create({
            user: user._id,
            specialization: specialization || "General Medicine",
            consultationFee: consultationFee ?? 500,
        });
    }

    const token = signToken(user._id);
    res.status(201).json({
        token,
        user: { id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone },
    });
};

/**
 * Authenticate user and return JWT.
 */
const login = async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await user.comparePassword(password))) {
        return res.status(401).json({ message: "Invalid email or password" });
    }

    const token = signToken(user._id);
    res.json({
        token,
        user: { id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone },
    });
};

/**
 * Return the currently authenticated user.
 */
const getMe = async (req, res) => {
    res.json({ user: req.user });
};

module.exports = { register, login, getMe };
