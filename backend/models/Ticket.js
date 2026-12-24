const mongoose = require("mongoose");

const ticketReplySchema = new mongoose.Schema(
    {
        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        senderName: {
            type: String,
            trim: true,
        },
        senderRole: {
            type: String,
            enum: ["patient", "doctor", "admin"],
            required: true,
        },
        message: {
            type: String,
            required: true,
            trim: true,
        },
        createdAt: {
            type: Date,
            default: Date.now,
        },
    },
    { _id: false }
);

const ticketSchema = new mongoose.Schema(
    {
        patient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Patient",
        },
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        category: {
            type: String,
            enum: ["billing", "appointment", "medical_record", "service", "other"],
            default: "service",
        },
        subject: {
            type: String,
            required: [true, "Ticket subject is required"],
            trim: true,
        },
        description: {
            type: String,
            required: [true, "Ticket description is required"],
            trim: true,
        },
        priority: {
            type: String,
            enum: ["low", "normal", "high", "urgent"],
            default: "normal",
        },
        sentiment: {
            type: String,
            enum: ["positive", "neutral", "negative"],
            default: "neutral",
        },
        status: {
            type: String,
            enum: ["open", "in_progress", "resolved", "closed"],
            default: "open",
        },
        replies: [ticketReplySchema],
    },
    { timestamps: true }
);

ticketSchema.index({ user: 1, status: 1, createdAt: -1 });
ticketSchema.index({ status: 1, priority: 1, createdAt: -1 });
ticketSchema.index({ patient: 1 });

module.exports = mongoose.model("Ticket", ticketSchema);
