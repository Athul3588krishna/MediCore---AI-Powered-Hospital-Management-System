const Lead = require("../models/Lead");
const FollowUp = require("../models/FollowUp");
const Feedback = require("../models/Feedback");
const Ticket = require("../models/Ticket");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const { assertValidObjectId } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");
const { broadcastEvent } = require("../utils/realtimeHub");
const { assertDoctorHasPatientBooking } = require("../utils/doctorScope");

const getAiBaseUrl = () => (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(/\/$/, "");

const localSentimentFallback = (text, rating) => {
    const lower = String(text || "").toLowerCase();
    const negWords = ["bad", "worst", "rude", "delay", "waiting", "wrong", "overcharged", "error", "complaint", "poor", "slow", "urgent"];
    const posWords = ["good", "great", "excellent", "helpful", "friendly", "fast", "smooth", "caring", "satisfied", "best"];
    const urgentWords = ["urgent", "immediately", "overcharged", "wrong bill", "critical", "serious", "rude"];

    const negHits = negWords.filter((w) => lower.includes(w)).length;
    const posHits = posWords.filter((w) => lower.includes(w)).length;
    const urgentHits = urgentWords.filter((w) => lower.includes(w)).length;

    let sentiment = "neutral";
    if ((rating !== undefined && rating !== null && Number(rating) <= 2) || negHits > posHits || urgentHits > 0) {
        sentiment = "negative";
    } else if ((rating !== undefined && rating !== null && Number(rating) >= 4) || posHits > negHits) {
        sentiment = "positive";
    }

    let urgency = "low";
    if (urgentHits > 0 || Number(rating) === 1 || negHits >= 2) urgency = "high";
    else if (sentiment === "negative") urgency = "normal";

    const tags = [];
    if (/bill|invoice|charge|payment|refund|fee/.test(lower)) tags.push("billing");
    if (/wait|delay|late|queue|slot|appointment/.test(lower)) tags.push("scheduling");
    if (/doctor|nurse|staff|rude|helpful|care/.test(lower)) tags.push("staff_care");
    if (tags.length === 0) tags.push("general");

    return {
        sentiment,
        urgency,
        tags,
        suggested_action:
            urgency === "high"
                ? "Escalate to Admin & schedule immediate patient callback"
                : sentiment === "negative"
                ? "Assign to CRM staff for follow-up"
                : "Acknowledge feedback in CRM log",
    };
};

const analyzeSentimentSafe = async (text, rating, category = "feedback") => {
    try {
        const headers = { "Content-Type": "application/json" };
        if (process.env.AI_INTERNAL_SECRET) {
            headers["X-Internal-Secret"] = process.env.AI_INTERNAL_SECRET;
        }
        const res = await fetch(`${getAiBaseUrl()}/api/ai/analyze-sentiment`, {
            method: "POST",
            headers,
            body: JSON.stringify({ text, rating, category }),
            signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
            return await res.json();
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
    if (preferredDoctor) {
        assertValidObjectId(preferredDoctor, "doctor ID");
    }

    const lead = await Lead.create({
        name: String(name).trim(),
        email: email ? String(email).trim().toLowerCase() : undefined,
        phone: String(phone).trim(),
        department: department ? String(department).trim() : "General Medicine",
        preferredDoctor: preferredDoctor || undefined,
        source: ["web_form", "ai_chat", "phone", "walk_in"].includes(source) ? source : "web_form",
        notes: notes ? String(notes).trim() : undefined,
    });

    await recordAudit({
        req,
        action: "CREATE_CRM_LEAD",
        resourceType: "Lead",
        resourceId: lead._id,
        details: `${lead.name} (${lead.department})`,
    });
    broadcastEvent("lead:created", { leadId: String(lead._id), department: lead.department });

    res.status(201).json(lead);
};

const getLeads = async (req, res) => {
    const filter = {};
    if (req.query.status) {
        filter.status = req.query.status;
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
    const validStatuses = ["new", "contacted", "booked", "converted", "closed"];
    if (status && !validStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid lead status" });
    }

    if (status) lead.status = status;
    if (notes !== undefined) lead.notes = String(notes).trim();
    if (followUpDate !== undefined) lead.followUpDate = followUpDate ? new Date(followUpDate) : undefined;
    if (department) lead.department = String(department).trim();

    await lead.save();
    await lead.populate({ path: "preferredDoctor", populate: { path: "user", select: "name" } });

    await recordAudit({
        req,
        action: "UPDATE_CRM_LEAD",
        resourceType: "Lead",
        resourceId: lead._id,
        details: `Status: ${lead.status}`,
    });
    broadcastEvent("lead:updated", { leadId: String(lead._id), status: lead.status });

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
    if (!reason || !String(reason).trim() || !dueDate) {
        return res.status(400).json({ message: "Patient, reason, and due date are required" });
    }

    let resolvedDoctorId = doctorId;
    if (req.user.role === "doctor") {
        const { doctor } = await assertDoctorHasPatientBooking(req.user._id, patientId);
        if (!resolvedDoctorId) {
            resolvedDoctorId = doctor._id;
        }
    }

    const followUp = await FollowUp.create({
        patient: patientId,
        doctor: resolvedDoctorId || undefined,
        appointment: appointmentId || undefined,
        reason: String(reason).trim(),
        dueDate: new Date(dueDate),
        notes: notes ? String(notes).trim() : undefined,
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

    const { status, reminderSent, notes } = req.body;
    if (status && !["pending", "completed", "missed"].includes(status)) {
        return res.status(400).json({ message: "Invalid follow-up status" });
    }

    if (status) followUp.status = status;
    if (reminderSent !== undefined) followUp.reminderSent = Boolean(reminderSent);
    if (notes !== undefined) followUp.notes = String(notes).trim();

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
        comment: String(comment).trim(),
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
    broadcastEvent("feedback:created", { feedbackId: String(feedback._id), escalated });

    res.status(201).json(feedback);
};

const updateFeedback = async (req, res) => {
    assertValidObjectId(req.params.id, "feedback ID");
    const feedback = await Feedback.findById(req.params.id);
    if (!feedback) {
        return res.status(404).json({ message: "Feedback not found" });
    }
    if (req.body.escalated !== undefined) feedback.escalated = Boolean(req.body.escalated);
    if (req.body.adminNote !== undefined) feedback.adminNote = String(req.body.adminNote).trim();
    await feedback.save();
    res.json(feedback);
};

// -------------------- SUPPORT TICKETS --------------------

const getTickets = async (req, res) => {
    const filter = {};
    if (req.user.role === "patient") {
        filter.user = req.user._id;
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
        category: ["billing", "appointment", "medical_record", "service", "other"].includes(category) ? category : "service",
        subject: String(subject).trim(),
        description: String(description).trim(),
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
    broadcastEvent("ticket:updated", { ticketId: String(ticket._id), priority });

    res.status(201).json(ticket);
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

    ticket.replies.push({
        sender: req.user._id,
        senderName: req.user.name,
        senderRole: req.user.role,
        message: String(message).trim(),
    });
    if (req.user.role !== "patient" && ticket.status === "open") {
        ticket.status = "in_progress";
    }

    await ticket.save();
    await ticket.populate("user", "name email role");
    broadcastEvent("ticket:updated", { ticketId: String(ticket._id), status: ticket.status });

    res.json(ticket);
};

const updateTicketStatus = async (req, res) => {
    assertValidObjectId(req.params.id, "ticket ID");
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) {
        return res.status(404).json({ message: "Ticket not found" });
    }

    const { status, priority } = req.body;
    if (status && !["open", "in_progress", "resolved", "closed"].includes(status)) {
        return res.status(400).json({ message: "Invalid ticket status" });
    }
    if (priority && !["low", "normal", "high", "urgent"].includes(priority)) {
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
    broadcastEvent("ticket:updated", { ticketId: String(ticket._id), status: ticket.status });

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
