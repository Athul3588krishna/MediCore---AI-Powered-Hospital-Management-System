const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const MedicalRecord = require("../models/MedicalRecord");
const Invoice = require("../models/Invoice");
const Lead = require("../models/Lead");
const FollowUp = require("../models/FollowUp");
const Feedback = require("../models/Feedback");
const Ticket = require("../models/Ticket");
const AuditLog = require("../models/AuditLog");
const { assertValidObjectId } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");

/**
 * Aggregate executive hospital + CRM + clinical + financial analytics for admins.
 */
const getAdminAnalytics = async (req, res) => {
    const [
        patientsCount,
        doctors,
        appointments,
        recordsCount,
        invoices,
        leads,
        followUps,
        feedbacks,
        tickets,
        recentAuditLogs,
    ] = await Promise.all([
        Patient.countDocuments(),
        Doctor.find().populate("user", "name email"),
        Appointment.find().select("status visitType noShowRisk doctor createdAt"),
        MedicalRecord.countDocuments(),
        Invoice.find().select("totalAmount status paymentMethod createdAt"),
        Lead.find().select("status department source createdAt"),
        FollowUp.find().select("status dueDate"),
        Feedback.find().select("rating sentiment urgency escalated"),
        Ticket.find().select("status priority category"),
        AuditLog.find().sort({ createdAt: -1 }).limit(15),
    ]);

    const paidInvoices = invoices.filter((i) => i.status === "paid");
    const unpaidInvoices = invoices.filter((i) => i.status === "unpaid");

    const revenue = {
        paidTotal: paidInvoices.reduce((s, i) => s + (i.totalAmount || 0), 0),
        unpaidTotal: unpaidInvoices.reduce((s, i) => s + (i.totalAmount || 0), 0),
        paidCount: paidInvoices.length,
        unpaidCount: unpaidInvoices.length,
    };

    const appointmentsByStatus = {
        total: appointments.length,
        pending: appointments.filter((a) => a.status === "pending").length,
        confirmed: appointments.filter((a) => a.status === "confirmed").length,
        completed: appointments.filter((a) => a.status === "completed").length,
        cancelled: appointments.filter((a) => a.status === "cancelled").length,
        videoConsults: appointments.filter((a) => a.visitType === "video").length,
        highNoShowRisk: appointments.filter((a) => a.noShowRisk === "high" && ["pending", "confirmed"].includes(a.status)).length,
    };

    const crmFunnel = {
        totalLeads: leads.length,
        new: leads.filter((l) => l.status === "new").length,
        contacted: leads.filter((l) => l.status === "contacted").length,
        booked: leads.filter((l) => l.status === "booked").length,
        converted: leads.filter((l) => l.status === "converted").length,
        closed: leads.filter((l) => l.status === "closed").length,
    };

    const ratingSum = feedbacks.reduce((s, f) => s + (f.rating || 0), 0);
    const feedbackStats = {
        total: feedbacks.length,
        averageRating: feedbacks.length > 0 ? Number((ratingSum / feedbacks.length).toFixed(2)) : 0,
        positive: feedbacks.filter((f) => f.sentiment === "positive").length,
        neutral: feedbacks.filter((f) => f.sentiment === "neutral").length,
        negative: feedbacks.filter((f) => f.sentiment === "negative").length,
        escalated: feedbacks.filter((f) => f.escalated).length,
    };

    const ticketStats = {
        total: tickets.length,
        open: tickets.filter((t) => t.status === "open").length,
        in_progress: tickets.filter((t) => t.status === "in_progress").length,
        resolved: tickets.filter((t) => t.status === "resolved").length,
        urgent: tickets.filter((t) => (t.priority === "urgent" || t.priority === "high") && !["resolved", "closed"].includes(t.status)).length,
    };

    const followUpStats = {
        pending: followUps.filter((f) => f.status === "pending").length,
        completed: followUps.filter((f) => f.status === "completed").length,
        missed: followUps.filter((f) => f.status === "missed").length,
    };

    res.json({
        overview: {
            totalPatients: patientsCount,
            totalDoctors: doctors.length,
            verifiedDoctors: doctors.filter((d) => d.isVerified !== false).length,
            totalRecords: recordsCount,
        },
        revenue,
        appointmentsByStatus,
        crmFunnel,
        feedbackStats,
        ticketStats,
        followUpStats,
        doctors: doctors.map((d) => ({
            _id: d._id,
            name: d.user?.name || "Doctor",
            email: d.user?.email || "",
            specialization: d.specialization,
            consultationFee: d.consultationFee,
            isAvailable: d.isAvailable,
            isVerified: d.isVerified !== false,
        })),
        recentAuditLogs,
    });
};

const getAuditLogs = async (req, res) => {
    const filter = {};
    if (req.query.resourceType) {
        filter.resourceType = req.query.resourceType;
    }
    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(100);
    res.json(logs);
};

const toggleDoctorVerification = async (req, res) => {
    assertValidObjectId(req.params.id, "doctor ID");
    const doctor = await Doctor.findById(req.params.id).populate("user", "name email");
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }
    doctor.isVerified = req.body.isVerified !== undefined ? Boolean(req.body.isVerified) : !doctor.isVerified;
    await doctor.save();

    await recordAudit({
        req,
        action: doctor.isVerified ? "VERIFY_DOCTOR" : "UNVERIFY_DOCTOR",
        resourceType: "Doctor",
        resourceId: doctor._id,
        details: doctor.user?.name,
    });

    res.json(doctor);
};

module.exports = { getAdminAnalytics, getAuditLogs, toggleDoctorVerification };
