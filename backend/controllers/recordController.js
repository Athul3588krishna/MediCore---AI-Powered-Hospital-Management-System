const fs = require("fs");
const path = require("path");
const MedicalRecord = require("../models/MedicalRecord");
const Doctor = require("../models/Doctor");
const Patient = require("../models/Patient");
const { assertValidObjectId } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");
const { notifyUsers } = require("../utils/notifier");
const { generatePrescriptionPdf } = require("../utils/pdfGenerator");
const { assertDoctorHasPatientBooking } = require("../utils/doctorScope");
const { cleanupDiskFile } = require("../middleware/uploadMiddleware");

const LAB_REPORTS_DIR = path.resolve(__dirname, "..", "uploads", "lab-reports");

const isSafeLabFileUrl = (value) => {
    if (!value) return true;
    const str = String(value).trim();
    if (str.startsWith("/uploads/lab-reports/") && !str.includes("..")) return true;
    try {
        const parsed = new URL(str);
        return parsed.protocol === "https:";
    } catch {
        return false;
    }
};

const populateRecord = (queryOrDoc) =>
    queryOrDoc
        .populate({ path: "patient", populate: { path: "user", select: "name email phone" } })
        .populate({ path: "doctor", populate: { path: "user", select: "name email" } })
        .populate({ path: "appointment", select: "date timeSlot status" });

/**
 * List medical records scoped to the authenticated user's role.
 */
const getRecords = async (req, res) => {
    const filter = {};

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient) return res.json([]);
        filter.patient = patient._id;
    } else if (req.user.role === "doctor") {
        if (req.query.patientId) {
            assertValidObjectId(req.query.patientId, "patient ID");
            await assertDoctorHasPatientBooking(req.user._id, req.query.patientId);
            filter.patient = req.query.patientId;
        } else {
            const doctor = await Doctor.findOne({ user: req.user._id });
            if (!doctor) return res.json([]);
            filter.doctor = doctor._id;
        }
    } else if (req.query.patientId) {
        assertValidObjectId(req.query.patientId, "patient ID");
        filter.patient = req.query.patientId;
    }

    const records = await populateRecord(MedicalRecord.find(filter)).sort({ createdAt: -1 });
    res.json(records);
};

/**
 * Create a medical record (doctor/admin only).
 */
const createRecord = async (req, res) => {
    const { patientId, appointmentId, diagnosis, symptoms, prescriptions, labReports, notes } = req.body;

    assertValidObjectId(patientId, "patient ID");
    const patient = await Patient.findById(patientId);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (!diagnosis || !String(diagnosis).trim()) {
        return res.status(400).json({ message: "Diagnosis is required" });
    }

    let doctorId = req.body.doctorId;
    if (req.user.role === "doctor") {
        const { doctor } = await assertDoctorHasPatientBooking(req.user._id, patientId);
        doctorId = doctor._id;
    } else {
        assertValidObjectId(doctorId, "doctor ID");
        const doctor = await Doctor.findById(doctorId);
        if (!doctor) {
            return res.status(404).json({ message: "Doctor not found" });
        }
    }

    if (appointmentId) {
        assertValidObjectId(appointmentId, "appointment ID");
    }

    const record = await MedicalRecord.create({
        patient: patientId,
        doctor: doctorId,
        appointment: appointmentId || undefined,
        diagnosis: String(diagnosis).trim(),
        symptoms: Array.isArray(symptoms) ? symptoms : [],
        prescriptions: Array.isArray(prescriptions) ? prescriptions : [],
        labReports: Array.isArray(labReports) ? labReports : [],
        notes: notes ? String(notes).trim() : undefined,
    });

    await record.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email" } },
        { path: "appointment", select: "date timeSlot status" },
    ]);

    await recordAudit({
        req,
        action: "CREATE_MEDICAL_RECORD",
        resourceType: "MedicalRecord",
        resourceId: record._id,
        details: `Diagnosis: ${record.diagnosis}`,
    });

    res.status(201).json(record);
};

/**
 * Update an existing medical record (doctor/admin only).
 */
const updateRecord = async (req, res) => {
    assertValidObjectId(req.params.id, "medical record ID");
    const record = await MedicalRecord.findById(req.params.id);
    if (!record) {
        return res.status(404).json({ message: "Medical record not found" });
    }
    if (req.user.role === "doctor") {
        const { doctor } = await assertDoctorHasPatientBooking(req.user._id, record.patient);
        if (!doctor || record.doctor.toString() !== doctor._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot edit another doctor's medical record" });
        }
    }

    const { diagnosis, symptoms, prescriptions, notes } = req.body;
    if (diagnosis !== undefined) {
        if (!String(diagnosis).trim()) {
            return res.status(400).json({ message: "Diagnosis cannot be empty" });
        }
        record.diagnosis = String(diagnosis).trim();
    }
    if (Array.isArray(symptoms)) record.symptoms = symptoms;
    if (Array.isArray(prescriptions)) record.prescriptions = prescriptions;
    if (notes !== undefined) record.notes = String(notes).trim();

    await record.save();
    await record.populate([
        { path: "patient", populate: { path: "user", select: "name email phone" } },
        { path: "doctor", populate: { path: "user", select: "name email" } },
        { path: "appointment", select: "date timeSlot status" },
    ]);

    await recordAudit({
        req,
        action: "UPDATE_MEDICAL_RECORD",
        resourceType: "MedicalRecord",
        resourceId: record._id,
    });

    res.json(record);
};

/**
 * Get medical records for a specific patient.
 */
const getPatientRecords = async (req, res) => {
    assertValidObjectId(req.params.patientId, "patient ID");
    const patient = await Patient.findById(req.params.patientId);
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    if (req.user.role === "patient" && patient.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden" });
    }
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, patient._id);
    }

    const records = await populateRecord(MedicalRecord.find({ patient: req.params.patientId })).sort({
        createdAt: -1,
    });

    await recordAudit({
        req,
        action: "VIEW_PATIENT_RECORDS",
        resourceType: "Patient",
        resourceId: req.params.patientId,
    });

    res.json(records);
};

/**
 * Attach a lab report file (or link) to an existing medical record.
 */
const addLabReport = async (req, res) => {
    try {
        assertValidObjectId(req.params.id, "medical record ID");
        const record = await MedicalRecord.findById(req.params.id);
        if (!record) {
            cleanupDiskFile(req.file?.path);
            return res.status(404).json({ message: "Medical record not found" });
        }
        if (req.user.role === "patient") {
            const patient = await Patient.findOne({ user: req.user._id });
            if (!patient || record.patient.toString() !== patient._id.toString()) {
                cleanupDiskFile(req.file?.path);
                return res.status(403).json({ message: "Forbidden: cannot attach reports to another patient's record" });
            }
        } else if (req.user.role === "doctor") {
            await assertDoctorHasPatientBooking(req.user._id, record.patient);
        }

        const title = (req.body.title && String(req.body.title).trim()) || req.file?.originalname;
        if (!title) {
            cleanupDiskFile(req.file?.path);
            return res.status(400).json({ message: "Lab report title or file is required" });
        }

        if (!req.file && req.body.fileUrl && !isSafeLabFileUrl(req.body.fileUrl)) {
            return res.status(400).json({
                message: "Lab report fileUrl must be an HTTPS URL or a local uploaded report path",
            });
        }

        const fileUrl = req.file ? `/uploads/lab-reports/${req.file.filename}` : req.body.fileUrl;
        record.labReports.push({
            title: title.slice(0, 200),
            fileUrl: fileUrl ? String(fileUrl).trim() : undefined,
            notes: req.body.notes ? String(req.body.notes).trim().slice(0, 1000) : undefined,
            uploadedBy: req.user.role,
        });

        await record.save();
        await record.populate([
            { path: "patient", populate: { path: "user", select: "name email phone" } },
            { path: "doctor", populate: { path: "user", select: "name email" } },
            { path: "appointment", select: "date timeSlot status" },
        ]);

        if (req.user.role === "patient" && record.doctor?.user?._id) {
            await notifyUsers({
                userIds: [record.doctor.user._id],
                type: "lab_report_uploaded",
                title: "Patient Uploaded External Report",
                message: `${record.patient?.user?.name || "A patient"} attached "${title.slice(0, 80)}" to their record.`,
                link: `/doctor/records?patientId=${record.patient?._id || record.patient}`,
            });
        } else if (req.user.role !== "patient" && record.patient?.user?._id) {
            await notifyUsers({
                userIds: [record.patient.user._id],
                type: "lab_report_uploaded",
                title: "New Lab Report Available",
                message: `"${title.slice(0, 80)}" was attached to your medical record.`,
                link: "/records",
            });
        }

        await recordAudit({
            req,
            action: req.user.role === "patient" ? "PATIENT_UPLOAD_LAB_REPORT" : "UPLOAD_LAB_REPORT",
            resourceType: "MedicalRecord",
            resourceId: record._id,
            details: title,
        });

        return res.status(201).json(record);
    } catch (error) {
        cleanupDiskFile(req.file?.path);
        throw error;
    }
};

/**
 * Stream a protected lab report file with strict role & patient ownership verification.
 */
const downloadLabReportFile = async (req, res) => {
    assertValidObjectId(req.params.id, "medical record ID");
    const idx = Number(req.params.reportIndex);
    if (!Number.isInteger(idx) || idx < 0) {
        return res.status(400).json({ message: "Invalid lab report index" });
    }

    const record = await MedicalRecord.findById(req.params.id);
    if (!record) {
        return res.status(404).json({ message: "Medical record not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient || record.patient.toString() !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot access another patient's lab report" });
        }
    } else if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, record.patient);
    }

    const report = record.labReports?.[idx];
    if (!report || !report.fileUrl) {
        return res.status(404).json({ message: "Lab report file not found" });
    }

    const safeFileName = path.basename(report.fileUrl);
    const resolvedPath = path.resolve(LAB_REPORTS_DIR, safeFileName);
    if (!resolvedPath.startsWith(LAB_REPORTS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
        return res.status(404).json({ message: "Lab report file does not exist on server" });
    }

    await recordAudit({
        req,
        action: "VIEW_LAB_REPORT",
        resourceType: "MedicalRecord",
        resourceId: record._id,
        details: report.title,
    });

    return res.sendFile(resolvedPath);
};

/**
 * Generate and download a printable PDF prescription / medical record summary.
 */
const downloadRecordPdf = async (req, res) => {
    assertValidObjectId(req.params.id, "medical record ID");
    const record = await populateRecord(MedicalRecord.findById(req.params.id));
    if (!record) {
        return res.status(404).json({ message: "Medical record not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        const recordPatientId = record.patient?._id ? record.patient._id.toString() : String(record.patient);
        if (!patient || recordPatientId !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot export another patient's record" });
        }
    } else if (req.user.role === "doctor") {
        const recordPatientId = record.patient?._id ? record.patient._id.toString() : String(record.patient);
        await assertDoctorHasPatientBooking(req.user._id, recordPatientId);
    }

    const pdfBuffer = generatePrescriptionPdf(record);
    await recordAudit({
        req,
        action: "EXPORT_RECORD_PDF",
        resourceType: "MedicalRecord",
        resourceId: record._id,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="prescription-${String(record._id).slice(-8)}.pdf"`);
    res.send(pdfBuffer);
};

module.exports = {
    getRecords,
    createRecord,
    updateRecord,
    getPatientRecords,
    addLabReport,
    downloadLabReportFile,
    downloadRecordPdf,
};
