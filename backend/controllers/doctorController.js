const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const MedicalRecord = require("../models/MedicalRecord");
const Patient = require("../models/Patient");
const { assertValidObjectId, escapeRegex } = require("../utils/validators");

/**
 * List doctors, optionally filtered by specialization, availability, or search query.
 */
const getDoctors = async (req, res) => {
    const filter = {};
    const allowUnverified = req.user?.role === "admin" && req.query.includeUnverified === "true";
    if (!allowUnverified) {
        filter.isVerified = true;
    }
    if (req.query.specialization) {
        filter.specialization = new RegExp(escapeRegex(req.query.specialization), "i");
    }
    if (req.query.available === "true") {
        filter.isAvailable = true;
    }

    let doctors = await Doctor.find(filter).populate("user", "name email phone");

    if (req.query.search) {
        const q = String(req.query.search).trim().toLowerCase();
        doctors = doctors.filter(
            (doc) =>
                doc.user?.name?.toLowerCase().includes(q) ||
                doc.specialization?.toLowerCase().includes(q) ||
                doc.qualification?.toLowerCase().includes(q)
        );
    }

    res.json(doctors);
};

/**
 * Get the authenticated doctor's own profile.
 */
const getMyDoctorProfile = async (req, res) => {
    const doctor = await Doctor.findOne({ user: req.user._id }).populate("user", "name email phone");
    if (!doctor) {
        return res.status(404).json({ message: "Doctor profile not found" });
    }
    res.json(doctor);
};

/**
 * Get dedicated dashboard metrics and appointment queue for the authenticated doctor.
 */
const getDoctorDashboard = async (req, res) => {
    const doctor = await Doctor.findOne({ user: req.user._id }).populate("user", "name email phone");
    if (!doctor) {
        return res.status(404).json({ message: "Doctor profile not found" });
    }

    const [appointments, recordsCount] = await Promise.all([
        Appointment.find({ doctor: doctor._id })
            .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
            .sort({ date: -1 }),
        MedicalRecord.countDocuments({ doctor: doctor._id }),
    ]);

    const bookedPatientIds = new Set(
        appointments.map((a) => String(a.patient?._id || a.patient)).filter(Boolean)
    );

    const stats = {
        totalAppointments: appointments.length,
        pending: appointments.filter((a) => a.status === "pending").length,
        confirmed: appointments.filter((a) => a.status === "confirmed").length,
        completed: appointments.filter((a) => a.status === "completed").length,
        recordsCreated: recordsCount,
        patientsCount: bookedPatientIds.size,
    };

    res.json({ doctor, stats, appointments: appointments.slice(0, 20) });
};

/**
 * Get a single doctor profile by ID.
 */
const getDoctorById = async (req, res) => {
    assertValidObjectId(req.params.id, "doctor ID");
    const doctor = await Doctor.findById(req.params.id).populate("user", "name email phone");
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }
    const isOwner = req.user && doctor.user && String(doctor.user._id || doctor.user) === String(req.user._id);
    if (doctor.isVerified === false && req.user?.role !== "admin" && !isOwner) {
        return res.status(403).json({ message: "Doctor profile is pending admin verification" });
    }
    res.json(doctor);
};

/**
 * Update the authenticated doctor's profile or availability (or any doctor for admin).
 */
const updateDoctor = async (req, res) => {
    assertValidObjectId(req.params.id, "doctor ID");
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }

    if (req.user.role !== "admin" && doctor.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden: cannot edit another doctor's profile" });
    }

    const allowed = [
        "specialization",
        "qualification",
        "experienceYears",
        "consultationFee",
        "availability",
        "bio",
        "isAvailable",
        "blockedDates",
    ];
    for (const key of allowed) {
        if (req.body[key] !== undefined) {
            doctor[key] = req.body[key];
        }
    }

    await doctor.save();
    await doctor.populate("user", "name email phone");
    res.json(doctor);
};

module.exports = { getDoctors, getMyDoctorProfile, getDoctorDashboard, getDoctorById, updateDoctor };
