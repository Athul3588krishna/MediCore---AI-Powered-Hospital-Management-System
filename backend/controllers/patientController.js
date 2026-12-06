const Patient = require("../models/Patient");

/**
 * List all patients (admin/doctor only).
 */
const getPatients = async (req, res) => {
    const patients = await Patient.find().populate("user", "name email phone");
    res.json(patients);
};

/**
 * Get a patient profile by ID (patient can only view their own profile).
 */
const getPatientById = async (req, res) => {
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
    const patient = await Patient.findById(req.params.id);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (req.user.role === "patient" && patient.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden" });
    }

    const allowed = ["dateOfBirth", "gender", "bloodGroup", "address", "emergencyContact", "allergies", "medicalHistory"];
    for (const key of allowed) {
        if (req.body[key] !== undefined) {
            patient[key] = req.body[key];
        }
    }

    await patient.save();
    res.json(patient);
};

module.exports = { getPatients, getPatientById, updatePatient };
