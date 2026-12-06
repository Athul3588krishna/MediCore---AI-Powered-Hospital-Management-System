const Invoice = require("../models/Invoice");
const Patient = require("../models/Patient");

/**
 * Generate a new invoice (admin/doctor only).
 */
const createInvoice = async (req, res) => {
    const { patientId, appointmentId, items } = req.body;
    const totalAmount = Array.isArray(items)
        ? items.reduce((sum, item) => sum + Number(item.amount || 0), 0)
        : 0;

    const invoice = await Invoice.create({
        patient: patientId,
        appointment: appointmentId,
        items,
        totalAmount,
    });

    res.status(201).json(invoice);
};

/**
 * List invoices (scoped to own invoices for patients).
 */
const getInvoices = async (req, res) => {
    const filter = {};
    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        filter.patient = patient ? patient._id : null;
    }

    const invoices = await Invoice.find(filter)
        .populate({ path: "patient", populate: { path: "user", select: "name email" } })
        .sort({ createdAt: -1 });

    res.json(invoices);
};

/**
 * Mark an invoice as paid.
 */
const payInvoice = async (req, res) => {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
        return res.status(404).json({ message: "Invoice not found" });
    }

    invoice.status = "paid";
    invoice.paymentMethod = req.body.paymentMethod || "online";
    invoice.paidAt = new Date();
    await invoice.save();

    res.json(invoice);
};

module.exports = { createInvoice, getInvoices, payInvoice };
