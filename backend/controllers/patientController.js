const Patient = require("../models/Patient");
const { assertValidObjectId } = require("../utils/validators");
const { getDoctorBookedPatientIds, assertDoctorHasPatientBooking } = require("../utils/doctorScope");
const { recordAudit } = require("../utils/auditLogger");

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
 * List patients (all for admin; scoped to booked patients for doctors).
 */
const getPatients = async (req, res) => {
    const filter = {};
    if (req.user.role === "doctor") {
        const { bookedPatientIds } = await getDoctorBookedPatientIds(req.user._id);
        if (bookedPatientIds.length === 0) {
            return res.json([]);
        }
        filter._id = { $in: bookedPatientIds };
    }

    let patients = await Patient.find(filter).populate("user", "name email phone").sort({ createdAt: -1 });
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

    const updatedFields = ALLOWED_PATIENT_FIELDS.filter((key) => req.body[key] !== undefined);
    await recordAudit({
        req,
        action: "UPDATE_PATIENT_PROFILE",
        resourceType: "Patient",
        resourceId: patient._id,
        details: updatedFields.length ? `Updated: ${updatedFields.join(", ")}` : undefined,
    });

    res.json(patient);
};

/**
 * Get a patient profile by ID (scoped to own profile for patients, booked patients for doctors).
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
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, patient._id);
    }

    res.json(patient);
};

/**
 * Update a patient profile (scoped to own profile for patients, booked patients for doctors).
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
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, patient._id);
    }

    applyPatientUpdates(patient, req.body);
    await patient.save();
    await patient.populate("user", "name email phone");

    const updatedFields = ALLOWED_PATIENT_FIELDS.filter((key) => req.body[key] !== undefined);
    await recordAudit({
        req,
        action: "UPDATE_PATIENT_PROFILE",
        resourceType: "Patient",
        resourceId: patient._id,
        details: updatedFields.length ? `Updated: ${updatedFields.join(", ")}` : undefined,
    });

    res.json(patient);
};

module.exports = {
    getPatients,
    getMyPatientProfile,
    updateMyPatientProfile,
    getPatientById,
    updatePatient,
};
