const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const MedicalRecord = require("../models/MedicalRecord");
const Patient = require("../models/Patient");
const { assertValidObjectId, escapeRegex } = require("../utils/validators");
const { parseTimeToMinutes } = require("../utils/slotScheduler");
const { recordAudit } = require("../utils/auditLogger");
const { notifyUsers } = require("../utils/notifier");

const VALID_DAYS = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

    const isAdmin = req.user.role === "admin";
    const isVerified = doctor.isVerified === true;

    if (!isAdmin && isVerified) {
        const feeChanged =
            req.body.consultationFee !== undefined && Number(req.body.consultationFee) !== Number(doctor.consultationFee);
        const specChanged =
            req.body.specialization !== undefined &&
            String(req.body.specialization).trim() !== String(doctor.specialization || "").trim();
        const licenseChanged =
            req.body.licenseNumber !== undefined &&
            String(req.body.licenseNumber).trim() !== String(doctor.licenseNumber || "").trim();
        if (feeChanged || specChanged || licenseChanged) {
            return res.status(403).json({
                message: "Verified doctors must contact an Administrator to change specialization, consultation fee, or medical license number",
            });
        }
    }

    const allowed = [
        "specialization",
        "qualification",
        "licenseNumber",
        "experienceYears",
        "consultationFee",
        "availability",
        "bio",
        "isAvailable",
        "slotDurationMinutes",
        "blockedDates",
    ];
    const changed = [];

    if (req.body.consultationFee !== undefined) {
        const fee = Number(req.body.consultationFee);
        if (!Number.isFinite(fee) || fee < 0 || fee > 100000) {
            return res.status(400).json({ message: "Consultation fee must be between 0 and 100000" });
        }
        doctor.consultationFee = fee;
        changed.push("consultationFee");
    }
    if (req.body.experienceYears !== undefined) {
        const years = Number(req.body.experienceYears);
        if (!Number.isFinite(years) || years < 0 || years > 80) {
            return res.status(400).json({ message: "Experience years must be between 0 and 80" });
        }
        doctor.experienceYears = years;
        changed.push("experienceYears");
    }
    if (req.body.slotDurationMinutes !== undefined) {
        const mins = Number(req.body.slotDurationMinutes);
        if (!Number.isFinite(mins) || mins < 10 || mins > 180) {
            return res.status(400).json({ message: "Slot duration must be between 10 and 180 minutes" });
        }
        doctor.slotDurationMinutes = Math.round(mins);
        changed.push("slotDurationMinutes");
    }
    if (req.body.availability !== undefined) {
        if (!Array.isArray(req.body.availability)) {
            return res.status(400).json({ message: "Availability must be an array of schedule slots" });
        }
        for (const slot of req.body.availability) {
            const start = parseTimeToMinutes(slot?.startTime);
            const end = parseTimeToMinutes(slot?.endTime);
            if (!VALID_DAYS.has(slot?.day) || start === null || end === null || end <= start) {
                return res.status(400).json({
                    message: "Each availability entry requires a valid weekday and HH:MM startTime before endTime",
                });
            }
        }
        doctor.availability = req.body.availability;
        changed.push("availability");
    }
    let newlyBlockedDates = [];
    if (req.body.blockedDates !== undefined) {
        if (!Array.isArray(req.body.blockedDates)) {
            return res.status(400).json({ message: "blockedDates must be an array of YYYY-MM-DD strings" });
        }
        const cleanedDates = [...new Set(req.body.blockedDates.map((d) => String(d).trim()).filter(Boolean))];
        if (cleanedDates.some((d) => !ISO_DATE_RE.test(d))) {
            return res.status(400).json({ message: "Blocked dates must use YYYY-MM-DD format" });
        }
        const existingSet = new Set(Array.isArray(doctor.blockedDates) ? doctor.blockedDates : []);
        newlyBlockedDates = cleanedDates.filter((d) => !existingSet.has(d));
        doctor.blockedDates = cleanedDates;
        changed.push("blockedDates");
    }

    for (const key of ["specialization", "qualification", "licenseNumber", "bio", "isAvailable"]) {
        if (allowed.includes(key) && req.body[key] !== undefined) {
            doctor[key] = typeof req.body[key] === "string" ? req.body[key].trim() : req.body[key];
            changed.push(key);
        }
    }

    await doctor.save();
    await doctor.populate("user", "name email phone");

    // Detect booked appointments affected by newly blocked leave dates and notify patients + admins
    const leaveConflicts = [];
    if (newlyBlockedDates.length > 0 && Appointment.db?.readyState === 1) {
        const affected = await Appointment.find({
            doctor: doctor._id,
            slotDateKey: { $in: newlyBlockedDates },
            status: { $in: ["pending", "confirmed"] },
        })
            .populate({ path: "patient", populate: { path: "user", select: "name" } })
            .lean();

        const byDate = new Map();
        for (const appt of affected) {
            const key = appt.slotDateKey;
            if (!byDate.has(key)) byDate.set(key, []);
            byDate.get(key).push(appt);

            const patientUserId = appt.patient?.user?._id || appt.patient?.user;
            if (patientUserId) {
                await notifyUsers({
                    userIds: [patientUserId],
                    type: "doctor_leave",
                    title: "Doctor Leave Alert — Please Reschedule",
                    message: `${doctor.user?.name || "Your doctor"} is unavailable on ${key} (Slot ${appt.timeSlot}). Please reschedule your visit.`,
                    link: "/appointments",
                });
            }
        }

        for (const [date, list] of byDate.entries()) {
            leaveConflicts.push({
                date,
                count: list.length,
                patients: list.map((a) => a.patient?.user?.name || "Patient"),
            });
        }

        if (leaveConflicts.length > 0) {
            const totalAffected = affected.length;
            await notifyUsers({
                roles: ["admin"],
                type: "doctor_leave",
                title: "Doctor Leave Conflict",
                message: `${doctor.user?.name || "A doctor"} blocked ${leaveConflicts.map((c) => c.date).join(", ")} affecting ${totalAffected} booked appointment(s).`,
                link: "/appointments",
            });
        }
    }

    if (changed.length > 0) {
        await recordAudit({
            req,
            action: "UPDATE_DOCTOR_PROFILE",
            resourceType: "Doctor",
            resourceId: doctor._id,
            details: `Updated: ${changed.join(", ")}${leaveConflicts.length ? ` (Leave conflicts: ${leaveConflicts.map((c) => `${c.date}:${c.count}`).join(", ")})` : ""}`,
        });
    }

    if (leaveConflicts.length > 0) {
        const plain = typeof doctor.toObject === "function" ? doctor.toObject() : { ...doctor };
        return res.json({ ...plain, leaveConflicts });
    }
    res.json(doctor);
};

module.exports = { getDoctors, getMyDoctorProfile, getDoctorDashboard, getDoctorById, updateDoctor };
