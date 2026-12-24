const mongoose = require("mongoose");

const availabilitySlotSchema = new mongoose.Schema(
    {
        day: {
            type: String,
            enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            required: true,
        },
        startTime: { type: String, required: true },
        endTime: { type: String, required: true },
    },
    { _id: false }
);

const doctorSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
        },
        specialization: {
            type: String,
            required: [true, "Specialization is required"],
            trim: true,
        },
        qualification: {
            type: String,
            trim: true,
        },
        licenseNumber: {
            type: String,
            trim: true,
        },
        experienceYears: {
            type: Number,
            default: 0,
            min: 0,
        },
        consultationFee: {
            type: Number,
            required: [true, "Consultation fee is required"],
            min: 0,
        },
        availability: [availabilitySlotSchema],
        bio: {
            type: String,
            trim: true,
        },
        isAvailable: {
            type: Boolean,
            default: true,
        },
        isVerified: {
            type: Boolean,
            default: false,
        },
        slotDurationMinutes: {
            type: Number,
            default: 60,
            min: 10,
            max: 180,
        },
        blockedDates: [{ type: String, trim: true }],
    },
    { timestamps: true }
);

doctorSchema.index({ isVerified: 1, isAvailable: 1, specialization: 1 });

module.exports = mongoose.model("Doctor", doctorSchema);
