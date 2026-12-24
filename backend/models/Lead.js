const mongoose = require("mongoose");

const leadSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, "Visitor name is required"],
            trim: true,
        },
        email: {
            type: String,
            lowercase: true,
            trim: true,
        },
        phone: {
            type: String,
            required: [true, "Phone number is required"],
            trim: true,
        },
        department: {
            type: String,
            trim: true,
            default: "General Medicine",
        },
        preferredDoctor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Doctor",
        },
        source: {
            type: String,
            enum: ["web_form", "ai_chat", "phone", "walk_in"],
            default: "web_form",
        },
        notes: {
            type: String,
            trim: true,
        },
        status: {
            type: String,
            enum: ["new", "contacted", "booked", "converted", "closed"],
            default: "new",
        },
        followUpDate: {
            type: Date,
        },
        assignedTo: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        convertedPatient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Patient",
        },
    },
    { timestamps: true }
);

leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ department: 1, createdAt: -1 });

module.exports = mongoose.model("Lead", leadSchema);
