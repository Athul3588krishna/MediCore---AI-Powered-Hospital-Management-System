const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");

/**
 * Book a new appointment.
 */
const createAppointment = async (req, res) => {
    const { doctorId, patientId, date, timeSlot, reason } = req.body;

    let resolvedPatientId = patientId;
    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient) {
            return res.status(404).json({ message: "Patient profile not found" });
        }
        resolvedPatientId = patient._id;
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }

    const appointment = await Appointment.create({
        patient: resolvedPatientId,
        doctor: doctorId,
        date,
        timeSlot,
        reason,
    });

    res.status(201).json(appointment);
};

/**
 * List appointments scoped to the authenticated user's role.
 */
const getAppointments = async (req, res) => {
    const filter = {};

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        filter.patient = patient ? patient._id : null;
    } else if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        filter.doctor = doctor ? doctor._id : null;
    }

    const appointments = await Appointment.find(filter)
        .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name email phone" } })
        .sort({ date: -1 });

    res.json(appointments);
};

/**
 * Update appointment status or notes.
 */
const updateAppointmentStatus = async (req, res) => {
    const { status, notes } = req.body;
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
        return res.status(404).json({ message: "Appointment not found" });
    }

    if (status) appointment.status = status;
    if (notes !== undefined) appointment.notes = notes;

    await appointment.save();
    res.json(appointment);
};

module.exports = { createAppointment, getAppointments, updateAppointmentStatus };
