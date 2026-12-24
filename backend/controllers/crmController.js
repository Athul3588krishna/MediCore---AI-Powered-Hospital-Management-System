const Lead = require("../models/Lead");
const FollowUp = require("../models/FollowUp");
const Feedback = require("../models/Feedback");
const Ticket = require("../models/Ticket");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const { assertValidObjectId } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");
const { notifyUsers } = require("../utils/notifier");
const { broadcastEvent } = require("../utils/realtimeHub");
const { getDoctorBookedPatientIds, assertDoctorHasPatientBooking } = require("../utils/doctorScope");
const { fetchAi, localSentimentFallback } = require("../services/aiClient");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_LEAD_STATUSES = ["new", "contacted", "booked", "converted", "closed"];
const VALID_LEAD_SOURCES = ["web_form", "ai_chat", "phone", "walk_in"];
const VALID_FOLLOWUP_STATUSES = ["pending", "completed", "missed"];
const VALID_TICKET_STATUSES = ["open", "in_progress", "resolved", "closed"];
const VALID_TICKET_PRIORITIES = ["low", "normal", "high", "urgent"];
const VALID_TICKET_CATEGORIES = ["billing", "appointment", "medical_record", "service", "other"];

const analyzeSentimentSafe = async (text, rating, category = "feedback") => {
    try {
        const { response, data } = await fetchAi("/api/ai/analyze-sentiment", {
            method: "POST",
            body: { text, rating, category },
            timeoutMs: 2500,
        });
        if (response.ok) {
            return data;
        }
    } catch {
        // Fallback locally if AI service is offline
    }
    return localSentimentFallback(text, rating);
};

// -------------------- LEADS --------------------

const createLead = async (req, res) => {
    const { name, email, phone, department, preferredDoctor, source = "web_form", notes } = req.body;
    if (!name || !String(name).trim() || !phone || !String(phone).trim()) {
        return res.status(400).json({ message: "Visitor name and phone number are required" });
    }
    const cleanPhone = String(phone).trim();
    if (cleanPhone.length < 7 || cleanPhone.length > 25) {
        return res.status(400).json({ message: "Please provide a valid phone number" });
    }
    let cleanEmail;
    if (email && String(email).trim()) {
        cleanEmail = String(email).trim().toLowerCase();
        if (!EMAIL_RE.test(cleanEmail)) {
            return res.status(400).json({ message: "Please provide a valid email address" });
        }
    }
    if (preferredDoctor) {
        assertValidObjectId(preferredDoctor, "doctor ID");
    }

    const lead = await Lead.create({
        name: String(name).trim().slice(0, 120),
        email: cleanEmail,
        phone: cleanPhone,
        department: department ? String(department).trim().slice(0, 100) : "General Medicine",
        preferredDoctor: preferredDoctor || undefined,
        source: VALID_LEAD_SOURCES.includes(source) ? source : "web_form",
        notes: notes ? String(notes).trim().slice(0, 1000) : undefined,
    });

    await recordAudit({
        req,
        action: "CREATE_CRM_LEAD",
        resourceType: "Lead",
        resourceId: lead._id,
        details: `${lead.name} (${lead.department})`,
    });
    broadcastEvent("lead:created", { leadId: String(lead._id), department: lead.department }, { roles: ["admin"] });

    res.status(201).json(lead);
};

const getLeads = async (req, res) => {
    const filter = {};
    if (req.query.status) {
        const status = String(req.query.status).trim();
        if (!VALID_LEAD_STATUSES.includes(status)) {
            return res.status(400).json({ message: "Invalid lead status filter" });
        }
        filter.status = status;
    }
    const leads = await Lead.find(filter)
        .populate({ path: "preferredDoctor", populate: { path: "user", select: "name" } })
        .sort({ createdAt: -1 });
    res.json(leads);
};

const updateLead = async (req, res) => {
    assertValidObjectId(req.params.id, "lead ID");
    const lead = await Lead.findById(req.params.id);
    if (!lead) {
        return res.status(404).json({ message: "Lead not found" });
    }

    const { status, notes, followUpDate, department } = req.body;
    if (status && !VALID_LEAD_STATUSES.includes(status)) {
        return res.status(400).json({ message: "Invalid lead status" });
    }

    if (status) lead.status = status;
    if (notes !== undefined) lead.notes = String(notes).trim().slice(0, 1000);
    if (followUpDate !== undefined) lead.followUpDate = followUpDate ? new Date(followUpDate) : undefined;
    if (department) lead.department = String(department).trim().slice(0, 100);

    await lead.save();
    await lead.populate({ path: "preferredDoctor", populate: { path: "user", select: "name" } });

    await recordAudit({
        req,
        action: "UPDATE_CRM_LEAD",
        resourceType: "Lead",
        resourceId: lead._id,
        details: `Status: ${lead.status}`,
    });
    broadcastEvent("lead:updated", { leadId: String(lead._id), status: lead.status }, { roles: ["admin"] });

    res.json(lead);
};

// -------------------- FOLLOW-UPS --------------------

const getFollowUps = async (req, res) => {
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

    const followUps = await FollowUp.find(filter)
        .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name" } })
        .sort({ dueDate: 1 });
    res.json(followUps);
};

const createFollowUp = async (req, res) => {
    const { patientId, doctorId, appointmentId, reason, dueDate, notes } = req.body;
    assertValidObjectId(patientId, "patient ID");
    if (appointmentId) {
        assertValidObjectId(appointmentId, "appointment ID");
    }
    if (!reason || !String(reason).trim() || !dueDate) {
        return res.status(400).json({ message: "Patient, reason, and due date are required" });
    }
    const parsedDueDate = new Date(dueDate);
    if (Number.isNaN(parsedDueDate.getTime())) {
        return res.status(400).json({ message: "Invalid due date" });
    }

    let resolvedDoctorId = doctorId;
    if (req.user.role === "doctor") {
        const { doctor } = await assertDoctorHasPatientBooking(req.user._id, patientId);
        // Prevent doctors from assigning follow-ups under another doctor's identity
        resolvedDoctorId = doctor._id;
    } else if (resolvedDoctorId) {
        assertValidObjectId(resolvedDoctorId, "doctor ID");
    }

    const followUp = await FollowUp.create({
        patient: patientId,
        doctor: resolvedDoctorId || undefined,
        appointment: appointmentId || undefined,
        reason: String(reason).trim().slice(0, 500),
        dueDate: parsedDueDate,
        notes: notes ? String(notes).trim().slice(0, 1000) : undefined,
        createdBy: req.user._id,
    });

    await followUp.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name" } },
    ]);

    res.status(201).json(followUp);
};

const updateFollowUp = async (req, res) => {
    assertValidObjectId(req.params.id, "follow-up ID");
    const followUp = await FollowUp.findById(req.params.id);
    if (!followUp) {
        return res.status(404).json({ message: "Follow-up not found" });
    }

    if (req.user.role === "doctor") {
        const { doctor, bookedPatientIds } = await getDoctorBookedPatientIds(req.user._id);
        const ownsFollowUp = doctor && followUp.doctor && String(followUp.doctor) === String(doctor._id);
        const hasBooking = bookedPatientIds.includes(String(followUp.patient));
        if (!ownsFollowUp && !hasBooking) {
            return res.status(403).json({
                message: "Forbidden: cannot modify another doctor's patient follow-up",
            });
        }
    }

    const { status, reminderSent, notes } = req.body;
    if (status && !VALID_FOLLOWUP_STATUSES.includes(status)) {
        return res.status(400).json({ message: "Invalid follow-up status" });
    }

    if (status) followUp.status = status;
    if (reminderSent !== undefined) followUp.reminderSent = Boolean(reminderSent);
    if (notes !== undefined) followUp.notes = String(notes).trim().slice(0, 1000);

    await followUp.save();
    await followUp.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name" } },
    ]);
    res.json(followUp);
};

// -------------------- FEEDBACK --------------------

const getFeedback = async (req, res) => {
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

    const list = await Feedback.find(filter)
        .populate({ path: "patient", populate: { path: "user", select: "name email" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name" } })
        .sort({ createdAt: -1 });
    res.json(list);
};

const createFeedback = async (req, res) => {
    const { doctorId, appointmentId, rating, comment } = req.body;
    const numericRating = Number(rating);
    if (!numericRating || numericRating < 1 || numericRating > 5 || !comment || !String(comment).trim()) {
        return res.status(400).json({ message: "Rating (1-5) and feedback comment are required" });
    }

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
        return res.status(404).json({ message: "Patient profile not found" });
    }
    if (doctorId) assertValidObjectId(doctorId, "doctor ID");
    if (appointmentId) assertValidObjectId(appointmentId, "appointment ID");

    const aiAnalysis = await analyzeSentimentSafe(String(comment).trim(), numericRating, "feedback");
    const escalated = aiAnalysis.sentiment === "negative" || aiAnalysis.urgency === "high";

    const feedback = await Feedback.create({
        patient: patient._id,
        doctor: doctorId || undefined,
        appointment: appointmentId || undefined,
        rating: numericRating,
        comment: String(comment).trim().slice(0, 2000),
        sentiment: aiAnalysis.sentiment,
        urgency: aiAnalysis.urgency,
        tags: aiAnalysis.tags || [],
        suggestedAction: aiAnalysis.suggested_action,
        escalated,
    });

    await feedback.populate([
        { path: "patient", populate: { path: "user", select: "name email" } },
        { path: "doctor", populate: { path: "user", select: "name" } },
    ]);

    await recordAudit({
        req,
        action: escalated ? "FEEDBACK_ESCALATED" : "CREATE_FEEDBACK",
        resourceType: "Feedback",
        resourceId: feedback._id,
        details: `Rating ${numericRating}/5, Sentiment: ${feedback.sentiment}`,
    });

    const targetUserIds = [req.user._id, feedback.doctor?.user?._id].filter(Boolean).map(String);
    broadcastEvent("feedback:created", { feedbackId: String(feedback._id), escalated }, { roles: ["admin"], userIds: targetUserIds });
    if (escalated) {
        await notifyUsers({
            roles: ["admin"],
            type: "feedback_escalated",
            title: "Escalated Negative Feedback",
            message: `Rating ${numericRating}/5 flagged as ${aiAnalysis.urgency} urgency — review in CRM.`,
            link: "/crm",
        });
    }

    res.status(201).json(feedback);
};

const updateFeedback = async (req, res) => {
    assertValidObjectId(req.params.id, "feedback ID");
    const feedback = await Feedback.findById(req.params.id);
    if (!feedback) {
        return res.status(404).json({ message: "Feedback not found" });
    }
    if (req.body.escalated !== undefined) feedback.escalated = Boolean(req.body.escalated);
    if (req.body.adminNote !== undefined) feedback.adminNote = String(req.body.adminNote).trim().slice(0, 1000);
    await feedback.save();
    res.json(feedback);
};

// -------------------- SUPPORT TICKETS --------------------

const getTickets = async (req, res) => {
    const filter = {};
    if (req.user.role === "patient") {
        filter.user = req.user._id;
    } else if (req.user.role === "doctor") {
        const { doctor, bookedPatientIds } = await getDoctorBookedPatientIds(req.user._id);
        if (!doctor || doctor.isVerified === false) {
            filter.user = req.user._id;
        } else if (bookedPatientIds.length > 0) {
            filter.$or = [{ user: req.user._id }, { patient: { $in: bookedPatientIds } }];
        } else {
            filter.user = req.user._id;
        }
    }

    const tickets = await Ticket.find(filter)
        .populate("user", "name email role")
        .populate({ path: "patient", populate: { path: "user", select: "name email" } })
        .sort({ createdAt: -1 });
    res.json(tickets);
};

const createTicket = async (req, res) => {
    const { category = "service", subject, description } = req.body;
    if (!subject || !String(subject).trim() || !description || !String(description).trim()) {
        return res.status(400).json({ message: "Subject and description are required" });
    }

    const patient = req.user.role === "patient" ? await Patient.findOne({ user: req.user._id }) : null;
    const analysis = await analyzeSentimentSafe(`${subject}. ${description}`, null, category);
    const priority = analysis.urgency === "high" ? "urgent" : analysis.sentiment === "negative" ? "high" : "normal";

    const ticket = await Ticket.create({
        patient: patient?._id,
        user: req.user._id,
        category: VALID_TICKET_CATEGORIES.includes(category) ? category : "service",
        subject: String(subject).trim().slice(0, 200),
        description: String(description).trim().slice(0, 2000),
        priority,
        sentiment: analysis.sentiment,
    });

    await ticket.populate("user", "name email role");

    await recordAudit({
        req,
        action: "CREATE_SUPPORT_TICKET",
        resourceType: "Ticket",
        resourceId: ticket._id,
        details: `Priority: ${priority}`,
    });
    broadcastEvent(
        "ticket:updated",
        { ticketId: String(ticket._id), priority },
        { roles: ["admin"], userIds: [String(req.user._id)] }
    );

    res.status(201).json(ticket);
};

const assertDoctorCanAccessTicket = async (user, ticket) => {
    if (String(ticket.user) === String(user._id)) return;
    if (!ticket.patient) {
        const err = new Error("Forbidden: cannot access another user's ticket");
        err.statusCode = 403;
        throw err;
    }
    await assertDoctorHasPatientBooking(user._id, ticket.patient);
};

const replyToTicket = async (req, res) => {
    assertValidObjectId(req.params.id, "ticket ID");
    const { message } = req.body;
    if (!message || !String(message).trim()) {
        return res.status(400).json({ message: "Reply message is required" });
    }

    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
        return res.status(404).json({ message: "Ticket not found" });
    }

    if (req.user.role === "patient" && ticket.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden: cannot reply to another patient's ticket" });
    }
    if (req.user.role === "doctor") {
        await assertDoctorCanAccessTicket(req.user, ticket);
    }

    ticket.replies.push({
        sender: req.user._id,
        senderName: req.user.name,
        senderRole: req.user.role,
        message: String(message).trim().slice(0, 2000),
    });
    if (req.user.role !== "patient" && ticket.status === "open") {
        ticket.status = "in_progress";
    }

    await ticket.save();
    await ticket.populate("user", "name email role");
    broadcastEvent(
        "ticket:updated",
        { ticketId: String(ticket._id), status: ticket.status },
        { roles: ["admin"], userIds: [String(ticket.user?._id || ticket.user)] }
    );
    if (req.user.role !== "patient") {
        await notifyUsers({
            userIds: [ticket.user?._id || ticket.user],
            type: "ticket_reply",
            title: `Support Reply: ${ticket.subject.slice(0, 60)}`,
            message: `${req.user.name} replied to your support ticket.`,
            link: "/support",
        });
    }

    res.json(ticket);
};

const updateTicketStatus = async (req, res) => {
    assertValidObjectId(req.params.id, "ticket ID");
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
        return res.status(404).json({ message: "Ticket not found" });
    }

    if (req.user.role === "doctor") {
        await assertDoctorCanAccessTicket(req.user, ticket);
    }

    const { status, priority } = req.body;
    if (status && !VALID_TICKET_STATUSES.includes(status)) {
        return res.status(400).json({ message: "Invalid ticket status" });
    }
    if (priority && !VALID_TICKET_PRIORITIES.includes(priority)) {
        return res.status(400).json({ message: "Invalid ticket priority" });
    }

    if (status) ticket.status = status;
    if (priority) ticket.priority = priority;
    await ticket.save();
    await ticket.populate("user", "name email role");

    await recordAudit({
        req,
        action: "UPDATE_SUPPORT_TICKET",
        resourceType: "Ticket",
        resourceId: ticket._id,
        details: `Status: ${ticket.status}, Priority: ${ticket.priority}`,
    });
    broadcastEvent(
        "ticket:updated",
        { ticketId: String(ticket._id), status: ticket.status },
        { roles: ["admin"], userIds: [String(ticket.user?._id || ticket.user)] }
    );
    if (req.user.role !== "patient") {
        await notifyUsers({
            userIds: [ticket.user?._id || ticket.user],
            type: "ticket_status",
            title: `Ticket Updated: ${ticket.subject.slice(0, 60)}`,
            message: `Your support ticket status is now ${ticket.status.replace("_", " ")} (${ticket.priority} priority).`,
            link: "/support",
        });
    }

    res.json(ticket);
};

module.exports = {
    createLead,
    getLeads,
    updateLead,
    getFollowUps,
    createFollowUp,
    updateFollowUp,
    getFeedback,
    createFeedback,
    updateFeedback,
    getTickets,
    createTicket,
    replyToTicket,
    updateTicketStatus,
};
