const Patient = require("../models/Patient");
const { assertValidObjectId } = require("../utils/validators");

const ALLOWED_PATIENT_FIELDS = [
    "dateOfBirth",
    "gender",
    "bloodGroup",
    "address",
    "emergencyContact",
    "allergies",
    "medicalHistory",
];

const applyPatientUpdates = (patient, body) => {
    for (const key of ALLOWED_PATIENT_FIELDS) {
        if (body[key] !== undefined) {
            patient[key] = body[key];
        }
    }
};

/**
 * List all patients (admin/doctor only), with optional search filter.
 */
const getPatients = async (req, res) => {
    let patients = await Patient.find().populate("user", "name email phone").sort({ createdAt: -1 });
    if (req.query.search) {
        const q = String(req.query.search).trim().toLowerCase();
        patients = patients.filter(
            (p) =>
                p.user?.name?.toLowerCase().includes(q) ||
                p.user?.email?.toLowerCase().includes(q) ||
                p.bloodGroup?.toLowerCase().includes(q)
        );
    }
    res.json(patients);
};

/**
 * Get the authenticated patient's own profile.
 */
const getMyPatientProfile = async (req, res) => {
    const patient = await Patient.findOne({ user: req.user._id }).populate("user", "name email phone");
    if (!patient) {
        return res.status(404).json({ message: "Patient profile not found" });
    }
    res.json(patient);
};

/**
 * Update the authenticated patient's own profile.
 */
const updateMyPatientProfile = async (req, res) => {
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
        return res.status(404).json({ message: "Patient profile not found" });
    }
    applyPatientUpdates(patient, req.body);
    await patient.save();
    await patient.populate("user", "name email phone");
    res.json(patient);
};

/**
 * Get a patient profile by ID (patient can only view their own profile).
 */
const getPatientById = async (req, res) => {
    assertValidObjectId(req.params.id, "patient ID");
    const patient = await Patient.findById(req.params.id).populate("user", "name email phone");
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (req.user.role === "patient" && patient.user._id.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden" });
    }

    res.json(patient);
};

/**
 * Update a patient profile.
 */
const updatePatient = async (req, res) => {
    assertValidObjectId(req.params.id, "patient ID");
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (req.user.role === "patient" && patient.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden" });
    }

    applyPatientUpdates(patient, req.body);
    await patient.save();
    await patient.populate("user", "name email phone");
    res.json(patient);
};

module.exports = {
    getPatients,
    getMyPatientProfile,
    updateMyPatientProfile,
    getPatientById,
    updatePatient,
};
