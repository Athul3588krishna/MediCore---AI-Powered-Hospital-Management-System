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
const { notifyUsers } = require("../utils/notifier");

const ALLOWED_AUDIT_RESOURCES = new Set([
    "Appointment",
    "Doctor",
    "Patient",
    "MedicalRecord",
    "Invoice",
    "Lead",
    "FollowUp",
    "Feedback",
    "Ticket",
    "KnowledgeBase",
]);

const countByField = (rows, field) => {
    const out = {};
    for (const row of rows) {
        const key = row._id || "unknown";
        out[key] = row.count;
    }
    return out;
};

/**
 * Aggregate executive hospital + CRM + clinical + financial analytics for admins.
 * Uses MongoDB aggregation pipelines when connected to avoid loading full collections into memory.
 */
const getAdminAnalytics = async (req, res) => {
    let patientsCount;
    let doctors;
    let recordsCount;
    let revenue;
    let appointmentsByStatus;
    let crmFunnel;
    let feedbackStats;
    let ticketStats;
    let followUpStats;
    let recentAuditLogs;

    if (Appointment.db?.readyState === 1 && typeof Appointment.aggregate === "function") {
        const [
            pCount,
            docs,
            rCount,
            invAgg,
            apptAgg,
            leadAgg,
            followUpAgg,
            fbAgg,
            ticketAgg,
            auditRows,
        ] = await Promise.all([
            Patient.countDocuments(),
            Doctor.find().populate("user", "name email"),
            MedicalRecord.countDocuments(),
            Invoice.aggregate([
                {
                    $group: {
                        _id: "$status",
                        total: { $sum: { $ifNull: ["$totalAmount", 0] } },
                        count: { $sum: 1 },
                    },
                },
            ]),
            Appointment.aggregate([
                {
                    $facet: {
                        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
                        video: [{ $match: { visitType: "video" } }, { $count: "count" }],
                        highRisk: [
                            { $match: { noShowRisk: "high", status: { $in: ["pending", "confirmed"] } } },
                            { $count: "count" },
                        ],
                    },
                },
            ]),
            Lead.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            FollowUp.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Feedback.aggregate([
                {
                    $group: {
                        _id: null,
                        total: { $sum: 1 },
                        ratingSum: { $sum: { $ifNull: ["$rating", 0] } },
                        positive: { $sum: { $cond: [{ $eq: ["$sentiment", "positive"] }, 1, 0] } },
                        neutral: { $sum: { $cond: [{ $eq: ["$sentiment", "neutral"] }, 1, 0] } },
                        negative: { $sum: { $cond: [{ $eq: ["$sentiment", "negative"] }, 1, 0] } },
                        escalated: { $sum: { $cond: ["$escalated", 1, 0] } },
                    },
                },
            ]),
            Ticket.aggregate([
                {
                    $facet: {
                        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
                        urgent: [
                            {
                                $match: {
                                    priority: { $in: ["urgent", "high"] },
                                    status: { $nin: ["resolved", "closed"] },
                                },
                            },
                            { $count: "count" },
                        ],
                    },
                },
            ]),
            AuditLog.find().sort({ createdAt: -1 }).limit(15),
        ]);

        patientsCount = pCount;
        doctors = docs;
        recordsCount = rCount;
        recentAuditLogs = auditRows;

        const invMap = Object.fromEntries(invAgg.map((i) => [i._id, i]));
        revenue = {
            paidTotal: Math.round((invMap.paid?.total || 0) * 100) / 100,
            unpaidTotal: Math.round((invMap.unpaid?.total || 0) * 100) / 100,
            refundedTotal: Math.round((invMap.refunded?.total || 0) * 100) / 100,
            paidCount: invMap.paid?.count || 0,
            unpaidCount: invMap.unpaid?.count || 0,
            refundedCount: invMap.refunded?.count || 0,
        };

        const apptFacet = apptAgg[0] || {};
        const apptMap = countByField(apptFacet.byStatus || []);
        const totalAppts = Object.values(apptMap).reduce((s, v) => s + v, 0);
        appointmentsByStatus = {
            total: totalAppts,
            pending: apptMap.pending || 0,
            confirmed: apptMap.confirmed || 0,
            completed: apptMap.completed || 0,
            cancelled: apptMap.cancelled || 0,
            videoConsults: apptFacet.video?.[0]?.count || 0,
            highNoShowRisk: apptFacet.highRisk?.[0]?.count || 0,
        };

        const leadMap = countByField(leadAgg);
        crmFunnel = {
            totalLeads: Object.values(leadMap).reduce((s, v) => s + v, 0),
            new: leadMap.new || 0,
            contacted: leadMap.contacted || 0,
            booked: leadMap.booked || 0,
            converted: leadMap.converted || 0,
            closed: leadMap.closed || 0,
        };

        const fb = fbAgg[0] || {};
        feedbackStats = {
            total: fb.total || 0,
            averageRating: fb.total > 0 ? Number((fb.ratingSum / fb.total).toFixed(2)) : 0,
            positive: fb.positive || 0,
            neutral: fb.neutral || 0,
            negative: fb.negative || 0,
            escalated: fb.escalated || 0,
        };

        const ticketFacet = ticketAgg[0] || {};
        const ticketMap = countByField(ticketFacet.byStatus || []);
        ticketStats = {
            total: Object.values(ticketMap).reduce((s, v) => s + v, 0),
            open: ticketMap.open || 0,
            in_progress: ticketMap.in_progress || 0,
            resolved: ticketMap.resolved || 0,
            urgent: ticketFacet.urgent?.[0]?.count || 0,
        };

        const fuMap = countByField(followUpAgg);
        followUpStats = {
            pending: fuMap.pending || 0,
            completed: fuMap.completed || 0,
            missed: fuMap.missed || 0,
        };
    } else {
        const [pCount, docs, appointments, rCount, invoices, leads, followUps, feedbacks, tickets, auditRows] =
            await Promise.all([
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

        patientsCount = pCount;
        doctors = docs;
        recordsCount = rCount;
        recentAuditLogs = auditRows;

        const paidInvoices = invoices.filter((i) => i.status === "paid");
        const unpaidInvoices = invoices.filter((i) => i.status === "unpaid");
        const refundedInvoices = invoices.filter((i) => i.status === "refunded");
        revenue = {
            paidTotal: Math.round(paidInvoices.reduce((s, i) => s + (i.totalAmount || 0), 0) * 100) / 100,
            unpaidTotal: Math.round(unpaidInvoices.reduce((s, i) => s + (i.totalAmount || 0), 0) * 100) / 100,
            refundedTotal: Math.round(refundedInvoices.reduce((s, i) => s + (i.totalAmount || 0), 0) * 100) / 100,
            paidCount: paidInvoices.length,
            unpaidCount: unpaidInvoices.length,
            refundedCount: refundedInvoices.length,
        };
        appointmentsByStatus = {
            total: appointments.length,
            pending: appointments.filter((a) => a.status === "pending").length,
            confirmed: appointments.filter((a) => a.status === "confirmed").length,
            completed: appointments.filter((a) => a.status === "completed").length,
            cancelled: appointments.filter((a) => a.status === "cancelled").length,
            videoConsults: appointments.filter((a) => a.visitType === "video").length,
            highNoShowRisk: appointments.filter((a) => a.noShowRisk === "high" && ["pending", "confirmed"].includes(a.status)).length,
        };
        crmFunnel = {
            totalLeads: leads.length,
            new: leads.filter((l) => l.status === "new").length,
            contacted: leads.filter((l) => l.status === "contacted").length,
            booked: leads.filter((l) => l.status === "booked").length,
            converted: leads.filter((l) => l.status === "converted").length,
            closed: leads.filter((l) => l.status === "closed").length,
        };
        const ratingSum = feedbacks.reduce((s, f) => s + (f.rating || 0), 0);
        feedbackStats = {
            total: feedbacks.length,
            averageRating: feedbacks.length > 0 ? Number((ratingSum / feedbacks.length).toFixed(2)) : 0,
            positive: feedbacks.filter((f) => f.sentiment === "positive").length,
            neutral: feedbacks.filter((f) => f.sentiment === "neutral").length,
            negative: feedbacks.filter((f) => f.sentiment === "negative").length,
            escalated: feedbacks.filter((f) => f.escalated).length,
        };
        ticketStats = {
            total: tickets.length,
            open: tickets.filter((t) => t.status === "open").length,
            in_progress: tickets.filter((t) => t.status === "in_progress").length,
            resolved: tickets.filter((t) => t.status === "resolved").length,
            urgent: tickets.filter((t) => (t.priority === "urgent" || t.priority === "high") && !["resolved", "closed"].includes(t.status)).length,
        };
        followUpStats = {
            pending: followUps.filter((f) => f.status === "pending").length,
            completed: followUps.filter((f) => f.status === "completed").length,
            missed: followUps.filter((f) => f.status === "missed").length,
        };
    }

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
            licenseNumber: d.licenseNumber || "",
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
        const resourceType = String(req.query.resourceType).trim();
        if (!ALLOWED_AUDIT_RESOURCES.has(resourceType)) {
            return res.status(400).json({ message: "Invalid resourceType filter" });
        }
        filter.resourceType = resourceType;
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 100, 1), 500);
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const skip = (page - 1) * limit;

    let query = AuditLog.find(filter).sort({ createdAt: -1 });
    if (typeof query.skip === "function" && skip > 0) {
        query = query.skip(skip);
    }
    const logs = await query.limit(limit);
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

    if (doctor.user?._id) {
        await notifyUsers({
            userIds: [doctor.user._id],
            type: "doctor_verification",
            title: doctor.isVerified ? "Doctor Account Verified" : "Doctor Verification Revoked",
            message: doctor.isVerified
                ? "Your profile is now live in the patient directory and accepting bookings."
                : "Your profile has been hidden from patient bookings by an Administrator.",
            link: "/doctor",
        });
    }

    res.json(doctor);
};

module.exports = { getAdminAnalytics, getAuditLogs, toggleDoctorVerification };
