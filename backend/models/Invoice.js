const mongoose = require("mongoose");

const invoiceItemSchema = new mongoose.Schema(
    {
        description: { type: String, required: true, trim: true },
        amount: { type: Number, required: true, min: 0 },
    },
    { _id: false }
);

const invoiceSchema = new mongoose.Schema(
    {
        patient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Patient",
            required: true,
        },
        appointment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Appointment",
        },
        items: {
            type: [invoiceItemSchema],
            validate: [(arr) => arr.length > 0, "At least one billing item is required"],
        },
        totalAmount: {
            type: Number,
            required: true,
            min: 0,
        },
        status: {
            type: String,
            enum: ["unpaid", "paid", "cancelled", "refunded"],
            default: "unpaid",
        },
        paymentMethod: {
            type: String,
            enum: ["cash", "card", "upi", "insurance", "online"],
        },
        paymentRef: {
            type: String,
            trim: true,
        },
        refundRef: {
            type: String,
            trim: true,
        },
        refundedAt: {
            type: Date,
        },
        invoiceNumber: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
        },
        currency: {
            type: String,
            default: "INR",
            trim: true,
        },
        paidAt: {
            type: Date,
        },
    },
    { timestamps: true }
);

invoiceSchema.index({ patient: 1, status: 1, createdAt: -1 });
invoiceSchema.index({ appointment: 1 });

module.exports = mongoose.model("Invoice", invoiceSchema);
