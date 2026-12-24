const mongoose = require("mongoose");

const followUpSchema = new mongoose.Schema(
    {
        patient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Patient",
            required: true,
        },
        doctor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Doctor",
        },
        appointment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Appointment",
        },
        reason: {
            type: String,
            required: [true, "Follow-up reason is required"],
            trim: true,
        },
        dueDate: {
            type: Date,
            required: [true, "Follow-up due date is required"],
        },
        status: {
            type: String,
            enum: ["pending", "completed", "missed"],
            default: "pending",
        },
        reminderSent: {
            type: Boolean,
            default: false,
        },
        notes: {
            type: String,
            trim: true,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
    },
    { timestamps: true }
);

followUpSchema.index({ status: 1, dueDate: 1 });
followUpSchema.index({ doctor: 1, dueDate: 1 });
followUpSchema.index({ patient: 1, dueDate: 1 });

module.exports = mongoose.model("FollowUp", followUpSchema);
