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
        visitType: {
            type: String,
            enum: ["in_person", "video"],
            default: "in_person",
        },
        meetingRoomId: {
            type: String,
            trim: true,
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

module.exports = mongoose.model("Appointment", appointmentSchema);
