const MedicalRecord = require("../models/MedicalRecord");
const Doctor = require("../models/Doctor");
const Patient = require("../models/Patient");

/**
 * Create a medical record (doctor/admin only).
 */
const createRecord = async (req, res) => {
    const { patientId, appointmentId, diagnosis, symptoms, prescriptions, labReports, notes } = req.body;

    let doctorId = req.body.doctorId;
    if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor) {
            return res.status(404).json({ message: "Doctor profile not found" });
        }
        doctorId = doctor._id;
    }

    const record = await MedicalRecord.create({
        patient: patientId,
        doctor: doctorId,
        appointment: appointmentId,
        diagnosis,
        symptoms,
        prescriptions,
        labReports,
        notes,
    });

    res.status(201).json(record);
};

/**
 * Get medical records for a specific patient.
 */
const getPatientRecords = async (req, res) => {
    const patient = await Patient.findById(req.params.patientId);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (req.user.role === "patient" && patient.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden" });
    }

    const records = await MedicalRecord.find({ patient: req.params.patientId })
        .populate({ path: "doctor", populate: { path: "user", select: "name email" } })
        .sort({ createdAt: -1 });

    res.json(records);
};

module.exports = { createRecord, getPatientRecords };
