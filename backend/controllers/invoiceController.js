const Invoice = require("../models/Invoice");
const Patient = require("../models/Patient");
const { assertValidObjectId } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");
const { generateInvoicePdf } = require("../utils/pdfGenerator");
const { broadcastEvent } = require("../utils/realtimeHub");
const { getDoctorBookedPatientIds, assertDoctorHasPatientBooking } = require("../utils/doctorScope");

const VALID_PAYMENT_METHODS = ["cash", "card", "upi", "insurance", "online"];
const PATIENT_PAYMENT_METHODS = ["card", "upi", "online"];

/**
 * Generate a new invoice (admin/doctor only).
 */
const createInvoice = async (req, res) => {
    const { patientId, appointmentId, items } = req.body;

    assertValidObjectId(patientId, "patient ID");
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, patientId);
    }
    const patient = await Patient.findById(patientId);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (appointmentId) {
        assertValidObjectId(appointmentId, "appointment ID");
    }

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "At least one billing item is required" });
    }

    const sanitizedItems = items.map((item) => ({
        description: String(item.description || "").trim(),
        amount: Number(item.amount),
    }));

    if (sanitizedItems.some((item) => !item.description || Number.isNaN(item.amount) || item.amount < 0)) {
        return res.status(400).json({ message: "Each billing item requires a description and non-negative amount" });
    }

    const totalAmount = sanitizedItems.reduce((sum, item) => sum + item.amount, 0);

    const invoice = await Invoice.create({
        patient: patientId,
        appointment: appointmentId || undefined,
        items: sanitizedItems,
        totalAmount,
    });

    await invoice.populate([
        { path: "patient", populate: { path: "user", select: "name email" } },
        { path: "appointment", select: "date timeSlot status" },
    ]);

    await recordAudit({
        req,
        action: "CREATE_INVOICE",
        resourceType: "Invoice",
        resourceId: invoice._id,
        details: `Total Rs.${totalAmount}`,
    });
    broadcastEvent("invoice:updated", { invoiceId: String(invoice._id) });

    res.status(201).json(invoice);
};

/**
 * List invoices (scoped to own invoices for patients).
 */
const getInvoices = async (req, res) => {
    const filter = {};
    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient) return res.json([]);
        filter.patient = patient._id;
    } else if (req.user.role === "doctor") {
        const { bookedPatientIds } = await getDoctorBookedPatientIds(req.user._id);
        if (bookedPatientIds.length === 0) return res.json([]);
        filter.patient = { $in: bookedPatientIds };
    }

    const invoices = await Invoice.find(filter)
        .populate({ path: "patient", populate: { path: "user", select: "name email" } })
        .populate({ path: "appointment", select: "date timeSlot status" })
        .sort({ createdAt: -1 });

    res.json(invoices);
};

/**
 * Mark an invoice as paid (restricted to invoice owner or staff, with role-aware payment methods).
 */
const payInvoice = async (req, res) => {
    assertValidObjectId(req.params.id, "invoice ID");
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient || invoice.patient.toString() !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot pay another patient's invoice" });
        }
    } else if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, invoice.patient);
    }

    if (invoice.status === "paid") {
        return res.status(400).json({ message: "Invoice is already paid" });
    }
    if (invoice.status === "cancelled") {
        return res.status(400).json({ message: "Cancelled invoice cannot be paid" });
    }

    const paymentMethod = req.body.paymentMethod || "online";
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
        return res.status(400).json({ message: "Invalid payment method" });
    }
    if (req.user.role === "patient" && !PATIENT_PAYMENT_METHODS.includes(paymentMethod)) {
        return res.status(403).json({ message: "Patients can only settle invoices via UPI, Card, or Online payment" });
    }

    invoice.status = "paid";
    invoice.paymentMethod = paymentMethod;
    invoice.paidAt = new Date();
    await invoice.save();

    await invoice.populate([
        { path: "patient", populate: { path: "user", select: "name email" } },
        { path: "appointment", select: "date timeSlot status" },
    ]);

    await recordAudit({
        req,
        action: "PAY_INVOICE",
        resourceType: "Invoice",
        resourceId: invoice._id,
        details: `Paid via ${paymentMethod}`,
    });
    broadcastEvent("invoice:updated", { invoiceId: String(invoice._id), status: "paid" });

    res.json(invoice);
};

/**
 * Cancel an unpaid invoice (admin/doctor only).
 */
const cancelInvoice = async (req, res) => {
    assertValidObjectId(req.params.id, "invoice ID");
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
    }
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, invoice.patient);
    }
    if (invoice.status === "paid") {
        return res.status(400).json({ message: "Paid invoices cannot be cancelled" });
    }

    invoice.status = "cancelled";
    await invoice.save();
    await invoice.populate([
        { path: "patient", populate: { path: "user", select: "name email" } },
        { path: "appointment", select: "date timeSlot status" },
    ]);

    await recordAudit({
        req,
        action: "CANCEL_INVOICE",
        resourceType: "Invoice",
        resourceId: invoice._id,
    });
    broadcastEvent("invoice:updated", { invoiceId: String(invoice._id), status: "cancelled" });

    res.json(invoice);
};

/**
 * Generate and download an itemized PDF invoice / payment receipt.
 */
const downloadInvoicePdf = async (req, res) => {
    assertValidObjectId(req.params.id, "invoice ID");
    const invoice = await Invoice.findById(req.params.id)
        .populate({ path: "patient", populate: { path: "user", select: "name email" } })
        .populate({ path: "appointment", select: "date timeSlot status" });

    if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        const invPatientId = invoice.patient?._id ? invoice.patient._id.toString() : String(invoice.patient);
        if (!patient || invPatientId !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot download another patient's invoice" });
        }
    } else if (req.user.role === "doctor") {
        const invPatientId = invoice.patient?._id ? invoice.patient._id.toString() : String(invoice.patient);
        await assertDoctorHasPatientBooking(req.user._id, invPatientId);
    }

    const pdfBuffer = generateInvoicePdf(invoice);
    await recordAudit({
        req,
        action: "EXPORT_INVOICE_PDF",
        resourceType: "Invoice",
        resourceId: invoice._id,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="invoice-${String(invoice._id).slice(-8)}.pdf"`);
    res.send(pdfBuffer);
};

module.exports = { createInvoice, getInvoices, payInvoice, cancelInvoice, downloadInvoicePdf };
