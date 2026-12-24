const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
    {
        patient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Patient",
            required: true,
        },
        doctor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Doctor",
            required: true,
        },
        date: {
            type: Date,
            required: [true, "Appointment date is required"],
        },
        slotDateKey: {
            type: String,
            trim: true,
        },
        timeSlot: {
            type: String,
            required: [true, "Time slot is required"],
            trim: true,
        },
        status: {
            type: String,
            enum: ["pending", "confirmed", "completed", "cancelled"],
            default: "pending",
        },
        reason: {
            type: String,
            trim: true,
        },
        notes: {
            type: String,
            trim: true,
        },
        cancellationReason: {
            type: String,
            trim: true,
        },
        visitType: {
            type: String,
            enum: ["in_person", "video"],
            default: "in_person",
        },
        meetingRoomId: {
            type: String,
            trim: true,
        },
        prepaidInvoice: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Invoice",
        },
        isPrepaid: {
            type: Boolean,
            default: false,
        },
        tokenNumber: {
            type: Number,
            min: 1,
        },
        noShowRisk: {
            type: String,
            enum: ["low", "medium", "high"],
            default: "low",
        },
        rescheduleCount: {
            type: Number,
            default: 0,
            min: 0,
        },
    },
    { timestamps: true }
);

appointmentSchema.index(
    { doctor: 1, slotDateKey: 1, timeSlot: 1 },
    {
        unique: true,
        partialFilterExpression: {
            slotDateKey: { $type: "string" },
            status: { $in: ["pending", "confirmed"] },
        },
    }
);
appointmentSchema.index({ patient: 1, date: -1 });
appointmentSchema.index({ doctor: 1, date: 1, status: 1 });

module.exports = mongoose.model("Appointment", appointmentSchema);
