const crypto = require("crypto");
const Appointment = require("../models/Appointment");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const MedicalRecord = require("../models/MedicalRecord");
const Invoice = require("../models/Invoice");
const FollowUp = require("../models/FollowUp");
const { nextSequence } = require("../models/Counter");
const { assertValidObjectId } = require("../utils/validators");
const {
    getDayRangeUtc,
    getTodayIsoInHospitalTz,
    computeSlotsForDate,
    estimateNoShowRisk,
} = require("../utils/slotScheduler");
const { recordAudit } = require("../utils/auditLogger");
const { notifyUsers } = require("../utils/notifier");
const { broadcastEvent } = require("../utils/realtimeHub");

const VALID_STATUSES = ["pending", "confirmed", "completed", "cancelled"];
const VALID_VISIT_TYPES = ["in_person", "video"];
const ALLOWED_TRANSITIONS = {
    pending: new Set(["pending", "confirmed", "completed", "cancelled"]),
    confirmed: new Set(["confirmed", "completed", "cancelled"]),
    completed: new Set(["completed"]),
    cancelled: new Set(["cancelled"]),
};

const populateAppointment = (queryOrDoc) =>
    queryOrDoc
        .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "prepaidInvoice", select: "invoiceNumber totalAmount status paymentMethod paidAt" });

const roundCurrency = (amount) => Math.round(Number(amount) * 100) / 100;

const safeApptDateLabel = (appt) => {
    if (appt?.slotDateKey) return appt.slotDateKey;
    if (appt?.date) {
        const d = new Date(appt.date);
        if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
    return "your scheduled date";
};

const buildQueueTargets = (appointment) => {
    const userIds = [
        appointment?.patient?.user?._id || appointment?.patient?.user,
        appointment?.doctor?.user?._id || appointment?.doctor?.user,
    ]
        .filter((id) => id && typeof id !== "object")
        .map(String);
    return { roles: ["admin"], userIds };
};

const allocateTokenNumber = async (doctorId, isoDate, range) => {
    if (Appointment.db?.readyState === 1) {
        try {
            return await nextSequence(`opd-token:${doctorId}:${isoDate}`);
        } catch {
            // Fall through to count-based fallback if counter fails
        }
    }
    const dayCount = await Appointment.countDocuments({
        doctor: doctorId,
        date: { $gte: range.dayStart, $lte: range.dayEnd },
        status: { $ne: "cancelled" },
    });
    return (Number.isFinite(dayCount) ? dayCount : 0) + 1;
};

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
 * Return live OPD queue status for today's appointments (in hospital local timezone).
 */
const getLiveQueue = async (req, res) => {
    const range = getDayRangeUtc(getTodayIsoInHospitalTz());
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
        const avgMinutes = Math.min(Math.max(Number(appt.doctor?.slotDurationMinutes) || 15, 10), 60);
        return {
            _id: appt._id,
            tokenNumber: appt.tokenNumber || position,
            position,
            estimatedWaitMinutes: Math.max(0, (position - 1) * avgMinutes),
            status: appt.status,
            visitType: appt.visitType || "in_person",
            timeSlot: appt.timeSlot,
            doctorName: appt.doctor?.user?.name || "Doctor",
            specialization: appt.doctor?.specialization || "",
            patientName: appt.patient?.user?.name || "Patient",
            isMine: myPatientId ? String(appt.patient?._id || appt.patient) === myPatientId : false,
        };
    });

    const visibleQueue = req.user.role === "patient" ? queue.filter((q) => q.isMine) : queue;

    res.json({
        date: range.isoDate,
        totalActive: visibleQueue.length,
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
    if (range.isoDate < getTodayIsoInHospitalTz()) {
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
    if (slotInfo.allSlots.length > 0 && !slotInfo.allSlots.includes(normalizedSlot)) {
        return res.status(400).json({ message: `Invalid time slot for ${slotInfo.dayName}. Please pick an available slot.` });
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

    const tokenNumber = await allocateTokenNumber(doctorId, range.isoDate, range);

    let pastTotal = 0;
    let pastCancelled = 0;
    if (typeof Appointment.countDocuments === "function") {
        pastTotal = await Appointment.countDocuments({ patient: resolvedPatientId });
        pastCancelled = await Appointment.countDocuments({ patient: resolvedPatientId, status: "cancelled" });
    }

    const meetingRoomId =
        visitType === "video" ? `medicore-${crypto.randomBytes(12).toString("hex")}` : undefined;

    let appointment;
    try {
        appointment = await Appointment.create({
            patient: resolvedPatientId,
            doctor: doctorId,
            date: range.dayStart,
            slotDateKey: range.isoDate,
            timeSlot: normalizedSlot,
            reason: reason ? String(reason).trim().slice(0, 500) : undefined,
            visitType,
            meetingRoomId,
            tokenNumber,
            noShowRisk: estimateNoShowRisk({ pastCancelled, pastTotal, dateInput: range.isoDate }),
        });
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(409).json({ message: "This time slot is already booked for the selected doctor" });
        }
        throw error;
    }

    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    // Video teleconsultations auto-generate a pre-payment invoice to unlock the WebRTC room
    if (visitType === "video" && Invoice.db?.readyState === 1) {
        try {
            const fee = Number.isFinite(Number(doctor.consultationFee)) ? Number(doctor.consultationFee) : 500;
            const year = new Date().getFullYear();
            const invoiceNumber = `INV-${year}-${String(await nextSequence(`invoice:${year}`)).padStart(4, "0")}`;
            const preInvoice = await Invoice.create({
                patient: resolvedPatientId,
                appointment: appointment._id,
                items: [
                    {
                        description: `Video Consultation (${doctor.specialization || "OPD"} - ${appointment.doctor?.user?.name || "Doctor"})`,
                        amount: roundCurrency(fee),
                    },
                ],
                totalAmount: roundCurrency(fee),
                invoiceNumber,
            });
            appointment.prepaidInvoice = preInvoice._id;
            appointment.isPrepaid = false;
            await appointment.save();
            await appointment.populate({
                path: "prepaidInvoice",
                select: "invoiceNumber totalAmount status paymentMethod paidAt",
            });
            broadcastEvent("invoice:updated", { invoiceId: String(preInvoice._id) }, buildQueueTargets(appointment));
        } catch {
            // Non-blocking if invoice creation fails in mock environments
        }
    }

    await recordAudit({
        req,
        action: "BOOK_APPOINTMENT",
        resourceType: "Appointment",
        resourceId: appointment._id,
        details: `Token #${tokenNumber} (${visitType}) booked for ${range.isoDate} ${normalizedSlot}`,
    });
    broadcastEvent(
        "queue:updated",
        { doctorId: String(doctorId), date: range.isoDate },
        buildQueueTargets(appointment)
    );
    await notifyUsers({
        userIds: [appointment.doctor?.user?._id],
        type: "appointment_booked",
        title: `New ${visitType === "video" ? "Video " : ""}Booking (Token #${tokenNumber})`,
        message: `${appointment.patient?.user?.name || "A patient"} booked ${range.isoDate} at ${normalizedSlot}.`,
        link: "/doctor/appointments",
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
 * Update appointment status or notes with strict role, ownership, and transition verification.
 */
const updateAppointmentStatus = async (req, res) => {
    assertValidObjectId(req.params.id, "appointment ID");
    const { status, notes, cancellationReason } = req.body;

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

    if (status && appointment.status) {
        const allowedNext = ALLOWED_TRANSITIONS[appointment.status];
        if (allowedNext && !allowedNext.has(status)) {
            return res.status(400).json({
                message: `Cannot change appointment status from ${appointment.status} to ${status}`,
            });
        }
    }

    if (status) appointment.status = status;
    if (notes !== undefined && req.user.role !== "patient") {
        appointment.notes = String(notes).trim().slice(0, 2000);
    }
    if (status === "cancelled" && cancellationReason !== undefined && String(cancellationReason).trim()) {
        appointment.cancellationReason = String(cancellationReason).trim().slice(0, 300);
    }

    await appointment.save();
    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    // Auto-refund paid prepaid video invoice or cancel unpaid linked invoice upon cancellation
    let refundMessage = "";
    if (status === "cancelled" && (appointment.prepaidInvoice || Invoice.db?.readyState === 1)) {
        try {
            const linkedInvoice = appointment.prepaidInvoice
                ? await Invoice.findById(appointment.prepaidInvoice)
                : await Invoice.findOne({ appointment: appointment._id, status: { $in: ["unpaid", "paid"] } });

            if (linkedInvoice && linkedInvoice.status === "paid" && appointment.visitType === "video") {
                linkedInvoice.status = "refunded";
                linkedInvoice.refundRef = `REF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
                linkedInvoice.refundedAt = new Date();
                await linkedInvoice.save();
                appointment.isPrepaid = false;
                await appointment.save();
                refundMessage = ` Refund ${linkedInvoice.refundRef} (Rs.${linkedInvoice.totalAmount}) initiated.`;
                broadcastEvent(
                    "invoice:updated",
                    { invoiceId: String(linkedInvoice._id), status: "refunded" },
                    buildQueueTargets(appointment)
                );
                await recordAudit({
                    req,
                    action: "AUTO_REFUND_INVOICE",
                    resourceType: "Invoice",
                    resourceId: linkedInvoice._id,
                    details: `Refunded Rs.${linkedInvoice.totalAmount} (${linkedInvoice.refundRef})`,
                });
            } else if (linkedInvoice && linkedInvoice.status === "unpaid") {
                linkedInvoice.status = "cancelled";
                await linkedInvoice.save();
                broadcastEvent(
                    "invoice:updated",
                    { invoiceId: String(linkedInvoice._id), status: "cancelled" },
                    buildQueueTargets(appointment)
                );
                await recordAudit({
                    req,
                    action: "AUTO_CANCEL_INVOICE",
                    resourceType: "Invoice",
                    resourceId: linkedInvoice._id,
                    details: "Cancelled unpaid invoice due to appointment cancellation",
                });
            }
        } catch {
            // Non-blocking refund/cancel sync error
        }
    }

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
    broadcastEvent(
        "queue:updated",
        { appointmentId: String(appointment._id), status: appointment.status },
        buildQueueTargets(appointment)
    );
    if (status === "confirmed") {
        await notifyUsers({
            userIds: [appointment.patient?.user?._id],
            type: "appointment_confirmed",
            title: "Appointment Confirmed",
            message: `${appointment.doctor?.user?.name || "Your doctor"} confirmed your visit on ${safeApptDateLabel(appointment)} at ${appointment.timeSlot}.`,
            link: "/appointments",
        });
    } else if (status === "cancelled") {
        const targetId = req.user.role === "patient" ? appointment.doctor?.user?._id : appointment.patient?.user?._id;
        const reasonSuffix = appointment.cancellationReason ? ` Reason: ${appointment.cancellationReason}.` : "";
        await notifyUsers({
            userIds: [targetId],
            type: "appointment_cancelled",
            title: "Appointment Cancelled",
            message: `Visit scheduled for ${safeApptDateLabel(appointment)} (${appointment.timeSlot}) was cancelled.${reasonSuffix}`,
            link: req.user.role === "patient" ? "/doctor/appointments" : "/appointments",
        });
        if (refundMessage && appointment.patient?.user?._id) {
            await notifyUsers({
                userIds: [appointment.patient.user._id],
                type: "invoice_refunded",
                title: "Prepaid Video Refund Initiated",
                message: `Your cancelled video visit payment has been marked refunded.${refundMessage}`,
                link: "/billing",
            });
        }
    }

    res.json(appointment);
};

/**
 * Reschedule an active appointment to a new date/slot with schedule and conflict checking.
 */
const rescheduleAppointment = async (req, res) => {
    assertValidObjectId(req.params.id, "appointment ID");
    const { date, timeSlot } = req.body;
    if (!date || !timeSlot || !String(timeSlot).trim()) {
        return res.status(400).json({ message: "New date and time slot are required" });
    }

    const range = getDayRangeUtc(date);
    if (!range || range.isoDate < getTodayIsoInHospitalTz()) {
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
    const targetDoctor = await Doctor.findById(appointment.doctor);
    if (targetDoctor) {
        if (targetDoctor.isVerified === false) {
            return res.status(403).json({ message: "Selected doctor is pending admin verification" });
        }
        if (!targetDoctor.isAvailable) {
            return res.status(400).json({ message: "Selected doctor is currently unavailable" });
        }
        const slotInfo = computeSlotsForDate(targetDoctor, date, []);
        if (slotInfo.isBlocked) {
            return res.status(400).json({ message: "Doctor is on leave on the selected date" });
        }
        if (Array.isArray(targetDoctor.availability) && targetDoctor.availability.length > 0 && !slotInfo.isWorkingDay) {
            return res.status(400).json({ message: `Doctor does not have OPD hours on ${slotInfo.dayName}` });
        }
        if (slotInfo.allSlots.length > 0 && !slotInfo.allSlots.includes(normalizedSlot)) {
            return res.status(400).json({ message: `Invalid time slot for ${slotInfo.dayName}` });
        }
    }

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

    const oldDateKey = appointment.slotDateKey || (appointment.date ? new Date(appointment.date).toISOString().slice(0, 10) : "");
    appointment.date = range.dayStart;
    appointment.slotDateKey = range.isoDate;
    appointment.timeSlot = normalizedSlot;
    appointment.rescheduleCount = (appointment.rescheduleCount || 0) + 1;

    if (oldDateKey !== range.isoDate) {
        appointment.tokenNumber = await allocateTokenNumber(appointment.doctor, range.isoDate, range);
    }

    let pastTotal = 0;
    let pastCancelled = 0;
    if (typeof Appointment.countDocuments === "function") {
        pastTotal = await Appointment.countDocuments({ patient: appointment.patient });
        pastCancelled = await Appointment.countDocuments({ patient: appointment.patient, status: "cancelled" });
    }
    appointment.noShowRisk = estimateNoShowRisk({ pastCancelled, pastTotal, dateInput: range.isoDate });

    try {
        await appointment.save();
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(409).json({ message: "This time slot is already booked for the selected doctor" });
        }
        throw error;
    }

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
    broadcastEvent("queue:updated", { appointmentId: String(appointment._id) }, buildQueueTargets(appointment));
    const notifyTarget = req.user.role === "patient" ? appointment.doctor?.user?._id : appointment.patient?.user?._id;
    await notifyUsers({
        userIds: [notifyTarget],
        type: "appointment_rescheduled",
        title: "Appointment Rescheduled",
        message: `Visit moved to ${range.isoDate} at ${normalizedSlot} (Token #${appointment.tokenNumber || "-"}).`,
        link: req.user.role === "patient" ? "/doctor/appointments" : "/appointments",
    });

    res.json(appointment);
};

/**
 * One-click consultation completion: completes visit idempotently and optionally creates EMR, Invoice, and FollowUp recall.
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

    if (followUpDays !== undefined && followUpDays !== null && followUpDays !== "") {
        const parsedDays = Number(followUpDays);
        if (!Number.isFinite(parsedDays) || parsedDays <= 0 || parsedDays > 365) {
            return res.status(400).json({ message: "followUpDays must be between 1 and 365" });
        }
    }

    if (Array.isArray(extraItems)) {
        for (const extra of extraItems) {
            const amt = Number(extra?.amount);
            if (!extra?.description || !String(extra.description).trim() || !Number.isFinite(amt) || amt < 0) {
                return res.status(400).json({ message: "Each extra billing item requires a description and valid non-negative amount" });
            }
        }
    }

    const existing = await Appointment.findById(req.params.id);
    if (!existing) {
        return res.status(404).json({ message: "Appointment not found" });
    }

    if (req.user.role === "doctor") {
        const ownDoctor = await Doctor.findOne({ user: req.user._id });
        if (!ownDoctor || existing.doctor.toString() !== ownDoctor._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot complete another doctor's appointment" });
        }
    }

    if (existing.status === "cancelled") {
        return res.status(400).json({ message: "Cancelled appointments cannot be completed" });
    }
    if (existing.status === "completed") {
        return res.status(409).json({ message: "Consultation has already been completed for this appointment" });
    }

    let appointment = existing;
    if (Appointment.db?.readyState === 1 && typeof Appointment.findOneAndUpdate === "function") {
        const updateFields = { status: "completed" };
        if (notes !== undefined) updateFields.notes = String(notes).trim().slice(0, 2000);
        const transitioned = await Appointment.findOneAndUpdate(
            { _id: existing._id, status: { $in: ["pending", "confirmed"] } },
            { $set: updateFields },
            { new: true }
        );
        if (!transitioned) {
            return res.status(409).json({ message: "Consultation has already been completed or cancelled" });
        }
        appointment = transitioned;
    } else {
        appointment.status = "completed";
        if (notes !== undefined) {
            appointment.notes = String(notes).trim().slice(0, 2000);
        }
        await appointment.save();
    }

    const doctor = await Doctor.findById(appointment.doctor).populate("user", "name");

    let createdRecord = null;
    if (diagnosis && String(diagnosis).trim()) {
        createdRecord = await MedicalRecord.create({
            patient: appointment.patient,
            doctor: appointment.doctor,
            appointment: appointment._id,
            diagnosis: String(diagnosis).trim(),
            symptoms: Array.isArray(symptoms) ? symptoms : [],
            prescriptions: Array.isArray(prescriptions) ? prescriptions : [],
            notes: notes ? String(notes).trim().slice(0, 2000) : undefined,
        });
    }

    let createdInvoice = null;
    const hasPrepaidInvoice = Boolean(appointment.prepaidInvoice);
    const shouldCreateExtraOnly = hasPrepaidInvoice && Array.isArray(extraItems) && extraItems.length > 0;
    if (autoInvoice && (!hasPrepaidInvoice || shouldCreateExtraOnly)) {
        const items = [];
        if (!hasPrepaidInvoice) {
            const fee = Number.isFinite(Number(doctor?.consultationFee)) ? Number(doctor.consultationFee) : 500;
            items.push({
                description: `Consultation (${doctor?.specialization || "OPD"} - ${doctor?.user?.name || "Doctor"})`,
                amount: roundCurrency(fee),
            });
        }
        if (Array.isArray(extraItems)) {
            for (const extra of extraItems) {
                items.push({
                    description: String(extra.description).trim(),
                    amount: roundCurrency(extra.amount),
                });
            }
        }
        const totalPaise = items.reduce((sum, i) => sum + Math.round(i.amount * 100), 0);
        const invoiceNumber =
            Invoice.db?.readyState === 1
                ? `INV-${new Date().getFullYear()}-${String(await nextSequence(`invoice:${new Date().getFullYear()}`)).padStart(4, "0")}`
                : undefined;
        createdInvoice = await Invoice.create({
            patient: appointment.patient,
            appointment: appointment._id,
            items,
            totalAmount: totalPaise / 100,
            ...(invoiceNumber ? { invoiceNumber } : {}),
        });
    }

    let createdFollowUp = null;
    if (followUpDays && Number(followUpDays) > 0) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + Number(followUpDays));
        createdFollowUp = await FollowUp.create({
            patient: appointment.patient,
            doctor: appointment.doctor,
            appointment: appointment._id,
            reason:
                (followUpReason && String(followUpReason).trim()) ||
                `Post-consultation follow-up (${diagnosis || "Review"})`,
            dueDate,
            createdBy: req.user._id,
        });
    }

    await appointment.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email phone" } },
    ]);

    const targets = buildQueueTargets(appointment);
    if (createdInvoice) {
        broadcastEvent("invoice:updated", { invoiceId: String(createdInvoice._id) }, targets);
    }
    await recordAudit({
        req,
        action: "COMPLETE_CONSULTATION",
        resourceType: "Appointment",
        resourceId: appointment._id,
        details: `Completed consultation${createdRecord ? " + EMR" : ""}${createdInvoice ? " + Invoice" : ""}${createdFollowUp ? " + FollowUp" : ""}`,
    });
    broadcastEvent("queue:updated", { appointmentId: String(appointment._id), status: "completed" }, targets);
    await notifyUsers({
        userIds: [appointment.patient?.user?._id],
        type: "consultation_completed",
        title: "Consultation Completed",
        message: `${doctor?.user?.name || "Your doctor"} completed your visit.${createdRecord ? " Your EMR & prescription PDF are ready." : ""}${createdInvoice ? " A new invoice is available in Billing." : ""}`,
        link: createdRecord ? "/records" : "/billing",
    });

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
