const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const MedicalRecord = require("../models/MedicalRecord");
const Invoice = require("../models/Invoice");
const FollowUp = require("../models/FollowUp");
const { assertValidObjectId } = require("../utils/validators");
const { getDayRangeUtc, computeSlotsForDate, estimateNoShowRisk } = require("../utils/slotScheduler");
const { recordAudit } = require("../utils/auditLogger");
const { broadcastEvent } = require("../utils/realtimeHub");

const VALID_STATUSES = ["pending", "confirmed", "completed", "cancelled"];
const VALID_VISIT_TYPES = ["in_person", "video"];

const populateAppointment = (queryOrDoc) =>
    queryOrDoc
        .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name email phone" } });

const todayIsoUtc = () => new Date().toISOString().slice(0, 10);

/**
 * Return dynamic schedule-synced slots and currently booked slots for a doctor on a date.
 */
const getAvailableSlots = async (req, res) => {
    const { doctorId, date } = req.query;
    if (!doctorId || !date) {
        return res.status(400).json({ message: "doctorId and date are required" });
    }
    assertValidObjectId(doctorId, "doctor ID");
    const range = getDayRangeUtc(date);
    if (!range) {
        return res.status(400).json({ message: "Invalid date" });
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }
    if (doctor.isVerified === false) {
        return res.status(403).json({ message: "Selected doctor is pending admin verification" });
    }

    const existing = await Appointment.find({
        doctor: doctorId,
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        status: { $in: ["pending", "confirmed"] },
    }).select("timeSlot");

    const bookedSlots = existing.map((a) => a.timeSlot);
    const result = computeSlotsForDate(doctor, date, bookedSlots);

    res.json({
        doctorId,
        date: range.isoDate,
        isDoctorAvailable: doctor.isAvailable,
        ...result,
    });
};

/**
 * Return live OPD queue status for today's appointments.
 */
const getLiveQueue = async (req, res) => {
    const range = getDayRangeUtc(todayIsoUtc());
    const filter = {
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        status: { $in: ["pending", "confirmed"] },
    };

    if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor) return res.json({ date: range.isoDate, queue: [], myTokens: [] });
        filter.doctor = doctor._id;
    }

    const todayAppts = await populateAppointment(Appointment.find(filter)).sort({ tokenNumber: 1, createdAt: 1 });

    let myPatientId = null;
    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        myPatientId = patient ? String(patient._id) : null;
    }

    const byDoctor = new Map();
    for (const appt of todayAppts) {
        const docId = String(appt.doctor?._id || appt.doctor);
        if (!byDoctor.has(docId)) byDoctor.set(docId, []);
        byDoctor.get(docId).push(appt);
    }

    const queue = todayAppts.map((appt) => {
        const docId = String(appt.doctor?._id || appt.doctor);
        const docQueue = byDoctor.get(docId) || [];
        const position = docQueue.findIndex((item) => String(item._id) === String(appt._id)) + 1;
        return {
            _id: appt._id,
            tokenNumber: appt.tokenNumber || position,
            position,
            estimatedWaitMinutes: Math.max(0, (position - 1) * 15),
            status: appt.status,
            visitType: appt.visitType || "in_person",
            timeSlot: appt.timeSlot,
            doctorName: appt.doctor?.user?.name || "Doctor",
            specialization: appt.doctor?.specialization || "",
            patientName: appt.patient?.user?.name || "Patient",
            isMine: myPatientId ? String(appt.patient?._id || appt.patient) === myPatientId : false,
        };
    });

    const visibleQueue =
        req.user.role === "patient"
            ? queue.filter((q) => q.isMine)
            : queue;

    res.json({
        date: range.isoDate,
        totalActive: queue.length,
        queue: visibleQueue,
    });
};

/**
 * Book a new appointment with availability, schedule, slot-conflict, and risk checks.
 */
const createAppointment = async (req, res) => {
    const { doctorId, patientId, date, timeSlot, reason, visitType = "in_person" } = req.body;

    if (!doctorId || !date || !timeSlot || !String(timeSlot).trim()) {
        return res.status(400).json({ message: "Doctor, date, and time slot are required" });
    }
    if (!VALID_VISIT_TYPES.includes(visitType)) {
        return res.status(400).json({ message: "Invalid visit type. Choose in_person or video" });
    }

    assertValidObjectId(doctorId, "doctor ID");
    const range = getDayRangeUtc(date);
    if (!range) {
        return res.status(400).json({ message: "Invalid appointment date" });
    }
    if (range.isoDate < todayIsoUtc()) {
        return res.status(400).json({ message: "Cannot book appointments in the past" });
    }

    let resolvedPatientId = patientId;
    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient) {
            return res.status(404).json({ message: "Patient profile not found" });
        }
        resolvedPatientId = patient._id;
    } else {
        assertValidObjectId(resolvedPatientId, "patient ID");
        const patientExists = await Patient.findById(resolvedPatientId);
        if (!patientExists) {
            return res.status(404).json({ message: "Patient not found" });
        }
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }
    if (doctor.isVerified === false) {
        return res.status(403).json({ message: "Selected doctor is pending admin verification" });
    }
    if (!doctor.isAvailable) {
        return res.status(400).json({ message: "Selected doctor is currently unavailable" });
    }

    const normalizedSlot = String(timeSlot).trim();
    const slotInfo = computeSlotsForDate(doctor, date, []);
    if (slotInfo.isBlocked) {
        return res.status(400).json({ message: "Doctor is on leave on the selected date" });
    }
    if (Array.isArray(doctor.availability) && doctor.availability.length > 0 && !slotInfo.isWorkingDay) {
        return res.status(400).json({ message: `Doctor does not have OPD hours on ${slotInfo.dayName}` });
    }

    const conflict = await Appointment.findOne({
        doctor: doctorId,
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        timeSlot: normalizedSlot,
        status: { $in: ["pending", "confirmed"] },
    });
    if (conflict) {
        return res.status(409).json({ message: "This time slot is already booked for the selected doctor" });
    }

    const dayCount = await Appointment.countDocuments({
        doctor: doctorId,
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        status: { $ne: "cancelled" },
    });
    const tokenNumber = (Number.isFinite(dayCount) ? dayCount : 0) + 1;

    let pastTotal = 0;
    let pastCancelled = 0;
    if (typeof Appointment.countDocuments === "function") {
        pastTotal = await Appointment.countDocuments({ patient: resolvedPatientId });
        pastCancelled = await Appointment.countDocuments({ patient: resolvedPatientId, status: "cancelled" });
    }

    const meetingRoomId =
        visitType === "video"
            ? `medicore-${String(doctorId).slice(-6)}-${Date.now().toString(36)}`
            : undefined;

    const appointment = await Appointment.create({
        patient: resolvedPatientId,
        doctor: doctorId,
        date: new Date(date),
        timeSlot: normalizedSlot,
        reason: reason ? String(reason).trim() : undefined,
        visitType,
        meetingRoomId,
        tokenNumber,
        noShowRisk: estimateNoShowRisk({ pastCancelled, pastTotal, dateInput: date }),
    });

    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    await recordAudit({
        req,
        action: "BOOK_APPOINTMENT",
        resourceType: "Appointment",
        resourceId: appointment._id,
        details: `Token #${tokenNumber} (${visitType}) booked for ${range.isoDate} ${normalizedSlot}`,
    });
    broadcastEvent("queue:updated", { doctorId: String(doctorId), date: range.isoDate });

    res.status(201).json(appointment);
};

/**
 * List appointments scoped to the authenticated user's role.
 */
const getAppointments = async (req, res) => {
    const filter = {};

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient) return res.json([]);
        filter.patient = patient._id;
    } else if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor) return res.json([]);
        filter.doctor = doctor._id;
    }

    const appointments = await populateAppointment(Appointment.find(filter)).sort({ date: -1 });
    res.json(appointments);
};

/**
 * Update appointment status or notes with strict role and ownership verification.
 */
const updateAppointmentStatus = async (req, res) => {
    assertValidObjectId(req.params.id, "appointment ID");
    const { status, notes } = req.body;

    if (status && !VALID_STATUSES.includes(status)) {
        return res.status(400).json({ message: "Invalid appointment status" });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
        return res.status(404).json({ message: "Appointment not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient || appointment.patient.toString() !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot modify another patient's appointment" });
        }
        if (status !== "cancelled" || notes !== undefined) {
            return res.status(403).json({ message: "Patients can only cancel their own appointments" });
        }
        if (appointment.status === "completed") {
            return res.status(400).json({ message: "Completed appointments cannot be cancelled" });
        }
    } else if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor || appointment.doctor.toString() !== doctor._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot modify another doctor's appointment" });
        }
    }

    if (status) appointment.status = status;
    if (notes !== undefined && req.user.role !== "patient") {
        appointment.notes = String(notes).trim();
    }

    await appointment.save();
    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    if (status === "cancelled" && FollowUp.db?.readyState === 1) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 2);
        FollowUp.create({
            patient: appointment.patient?._id || appointment.patient,
            doctor: appointment.doctor?._id || appointment.doctor,
            appointment: appointment._id,
            reason: "Cancelled appointment re-engagement call",
            dueDate,
            createdBy: req.user._id,
        }).catch(() => {});
    }

    await recordAudit({
        req,
        action: `APPOINTMENT_${String(status || "UPDATE").toUpperCase()}`,
        resourceType: "Appointment",
        resourceId: appointment._id,
    });
    broadcastEvent("queue:updated", { appointmentId: String(appointment._id), status: appointment.status });

    res.json(appointment);
};

/**
 * Reschedule an active appointment to a new date/slot with conflict checking.
 */
const rescheduleAppointment = async (req, res) => {
    assertValidObjectId(req.params.id, "appointment ID");
    const { date, timeSlot } = req.body;
    if (!date || !timeSlot || !String(timeSlot).trim()) {
        return res.status(400).json({ message: "New date and time slot are required" });
    }

    const range = getDayRangeUtc(date);
    if (!range || range.isoDate < todayIsoUtc()) {
        return res.status(400).json({ message: "Please select today or a future date" });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
        return res.status(404).json({ message: "Appointment not found" });
    }
    if (["completed", "cancelled"].includes(appointment.status)) {
        return res.status(400).json({ message: "Completed or cancelled appointments cannot be rescheduled" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient || appointment.patient.toString() !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot reschedule another patient's appointment" });
        }
    } else if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor || appointment.doctor.toString() !== doctor._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot reschedule another doctor's appointment" });
        }
    }

    const normalizedSlot = String(timeSlot).trim();
    const conflict = await Appointment.findOne({
        _id: { $ne: appointment._id },
        doctor: appointment.doctor,
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        timeSlot: normalizedSlot,
        status: { $in: ["pending", "confirmed"] },
    });
    if (conflict) {
        return res.status(409).json({ message: "This time slot is already booked for the selected doctor" });
    }

    appointment.date = new Date(date);
    appointment.timeSlot = normalizedSlot;
    appointment.rescheduleCount = (appointment.rescheduleCount || 0) + 1;
    await appointment.save();
    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    await recordAudit({
        req,
        action: "RESCHEDULE_APPOINTMENT",
        resourceType: "Appointment",
        resourceId: appointment._id,
        details: `Rescheduled to ${range.isoDate} ${normalizedSlot}`,
    });
    broadcastEvent("queue:updated", { appointmentId: String(appointment._id) });

    res.json(appointment);
};

/**
 * One-click consultation completion: completes visit, optionally creates EMR, Invoice, and FollowUp recall.
 */
const completeConsultation = async (req, res) => {
    assertValidObjectId(req.params.id, "appointment ID");
    const {
        diagnosis,
        symptoms = [],
        prescriptions = [],
        notes,
        autoInvoice = true,
        extraItems = [],
        followUpDays,
        followUpReason,
    } = req.body;

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
        return res.status(404).json({ message: "Appointment not found" });
    }

    if (req.user.role === "doctor") {
        const doctor = await Doctor.findOne({ user: req.user._id });
        if (!doctor || appointment.doctor.toString() !== doctor._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot complete another doctor's appointment" });
        }
    }

    const doctor = await Doctor.findById(appointment.doctor).populate("user", "name");
    appointment.status = "completed";
    if (notes !== undefined) {
        appointment.notes = String(notes).trim();
    }
    await appointment.save();

    let createdRecord = null;
    if (diagnosis && String(diagnosis).trim()) {
        createdRecord = await MedicalRecord.create({
            patient: appointment.patient,
            doctor: appointment.doctor,
            appointment: appointment._id,
            diagnosis: String(diagnosis).trim(),
            symptoms: Array.isArray(symptoms) ? symptoms : [],
            prescriptions: Array.isArray(prescriptions) ? prescriptions : [],
            notes: notes ? String(notes).trim() : undefined,
        });
    }

    let createdInvoice = null;
    if (autoInvoice) {
        const fee = doctor?.consultationFee ?? 500;
        const items = [
            {
                description: `Consultation (${doctor?.specialization || "OPD"} - ${doctor?.user?.name || "Doctor"})`,
                amount: Number(fee),
            },
        ];
        if (Array.isArray(extraItems)) {
            for (const extra of extraItems) {
                if (extra?.description && Number(extra.amount) >= 0) {
                    items.push({ description: String(extra.description).trim(), amount: Number(extra.amount) });
                }
            }
        }
        const totalAmount = items.reduce((sum, i) => sum + i.amount, 0);
        createdInvoice = await Invoice.create({
            patient: appointment.patient,
            appointment: appointment._id,
            items,
            totalAmount,
        });
        broadcastEvent("invoice:updated", { invoiceId: String(createdInvoice._id) });
    }

    let createdFollowUp = null;
    if (followUpDays && Number(followUpDays) > 0) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + Number(followUpDays));
        createdFollowUp = await FollowUp.create({
            patient: appointment.patient,
            doctor: appointment.doctor,
            appointment: appointment._id,
            reason: (followUpReason && String(followUpReason).trim()) || `Post-consultation follow-up (${diagnosis || "Review"})`,
            dueDate,
            createdBy: req.user._id,
        });
    }

    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    await recordAudit({
        req,
        action: "COMPLETE_CONSULTATION",
        resourceType: "Appointment",
        resourceId: appointment._id,
        details: `Completed consultation${createdRecord ? " + EMR" : ""}${createdInvoice ? " + Invoice" : ""}${createdFollowUp ? " + FollowUp" : ""}`,
    });
    broadcastEvent("queue:updated", { appointmentId: String(appointment._id), status: "completed" });

    res.json({
        appointment,
        record: createdRecord,
        invoice: createdInvoice,
        followUp: createdFollowUp,
    });
};

module.exports = {
    getAvailableSlots,
    getLiveQueue,
    createAppointment,
    getAppointments,
    updateAppointmentStatus,
    rescheduleAppointment,
    completeConsultation,
};
