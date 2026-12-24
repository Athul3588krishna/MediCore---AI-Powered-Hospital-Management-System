const mongoose = require("mongoose");

const feedbackSchema = new mongoose.Schema(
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
        rating: {
            type: Number,
            required: [true, "Rating is required"],
            min: 1,
            max: 5,
        },
        comment: {
            type: String,
            required: [true, "Feedback comment is required"],
            trim: true,
        },
        sentiment: {
            type: String,
            enum: ["positive", "neutral", "negative"],
            default: "neutral",
        },
        urgency: {
            type: String,
            enum: ["low", "normal", "high"],
            default: "low",
        },
        tags: [{ type: String, trim: true }],
        suggestedAction: {
            type: String,
            trim: true,
        },
        escalated: {
            type: Boolean,
            default: false,
        },
        adminNote: {
            type: String,
            trim: true,
        },
    },
    { timestamps: true }
);

feedbackSchema.index({ doctor: 1, createdAt: -1 });
feedbackSchema.index({ escalated: 1, sentiment: 1 });

module.exports = mongoose.model("Feedback", feedbackSchema);
