const mongoose = require("mongoose");

const prescriptionItemSchema = new mongoose.Schema(
    {
        medication: { type: String, required: true, trim: true },
        dosage: { type: String, required: true, trim: true },
        frequency: { type: String, trim: true },
        duration: { type: String, trim: true },
    },
    { _id: false }
);

const labReportSchema = new mongoose.Schema(
    {
        title: { type: String, required: true, trim: true },
        fileUrl: { type: String, trim: true },
        notes: { type: String, trim: true },
        uploadedBy: { type: String, enum: ["doctor", "admin", "patient"], default: "doctor" },
        uploadedAt: { type: Date, default: Date.now },
    },
    { _id: false }
);

const medicalRecordSchema = new mongoose.Schema(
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
        appointment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Appointment",
        },
        diagnosis: {
            type: String,
            required: [true, "Diagnosis is required"],
            trim: true,
        },
        symptoms: [{ type: String, trim: true }],
        prescriptions: [prescriptionItemSchema],
        labReports: [labReportSchema],
        notes: {
            type: String,
            trim: true,
        },
    },
    { timestamps: true }
);

medicalRecordSchema.index({ patient: 1, createdAt: -1 });
medicalRecordSchema.index({ doctor: 1, createdAt: -1 });
medicalRecordSchema.index({ appointment: 1 });

module.exports = mongoose.model("MedicalRecord", medicalRecordSchema);
